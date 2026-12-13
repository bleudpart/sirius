"""Authenticated multi-user session boundary for SIRIUS."""

import asyncio
import calendar
import base64
import hashlib
import hmac
import ipaddress
import io
import json
import os
import re
import secrets
import smtplib
import ssl
import time
import zipfile
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Optional

import bcrypt
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from cryptography.fernet import Fernet, InvalidToken
import sirius_totp as pyotp
from pydantic import BaseModel
from account_deletion import DeletionReview, deletion_plan, finalize_account_deletion, request_account_deletion

LEGACY_UID = "daniel@sirius.local"
_LOCAL_HOSTS = {"127.0.0.1", "::1", "localhost"}
_FORWARDED_HEADERS = {"forwarded", "x-forwarded-for", "x-forwarded-host", "x-real-ip"}
_ACCESS_TTL_SECONDS = 12 * 60 * 60
_REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60
_LOCK_SECONDS = 15 * 60
_RESET_TTL_SECONDS = 10 * 60
_PASSWORD_MIN_LENGTH = 8
_BCRYPT_MAX_PASSWORD_BYTES = 72


def _load_or_create_secret() -> bytes:
    env_secret = os.getenv("SIRIUS_AUTH_SECRET")
    if env_secret:
        return env_secret.encode("utf-8")
    try:
        from runtime_paths import data_dir

        secret_path = data_dir() / ".auth_secret"
        if secret_path.exists():
            stored = secret_path.read_text(encoding="utf-8").strip()
            if stored:
                return stored.encode("utf-8")
        generated = secrets.token_urlsafe(48)
        secret_path.write_text(generated, encoding="utf-8")
        try:
            os.chmod(secret_path, 0o600)
        except OSError:
            pass
        return generated.encode("utf-8")
    except Exception:
        return secrets.token_urlsafe(48).encode("utf-8")


_AUTH_SECRET = _load_or_create_secret()


class LoginRequest(BaseModel):
    email: str
    password: str
    code: str = ""


class LocalLoginRequest(BaseModel):
    password: str
    code: str = ""


class RegisterRequest(LoginRequest):
    name: str = ""


class PasswordResetRequest(BaseModel):
    email: str


class PasswordResetConfirm(BaseModel):
    email: str
    code: str
    password: str


class PrivacyDeleteRequest(BaseModel):
    confirm: bool = False


class MfaCodeRequest(BaseModel):
    code: str


def _normalize_email(value: str) -> str:
    email = (value or "").strip().lower()
    if "@" not in email or len(email) > 254:
        raise HTTPException(status_code=400, detail="Adresse email invalide.")
    return email


def _password_hash(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("ascii")


def _password_valid(password: str, encoded: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), encoded.encode("ascii"))
    except (ValueError, TypeError):
        return False


def _validate_new_password(password: str) -> str:
    if len(password) < _PASSWORD_MIN_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"Le mot de passe doit contenir au moins {_PASSWORD_MIN_LENGTH} caractères.",
        )
    if len(password.encode("utf-8")) > _BCRYPT_MAX_PASSWORD_BYTES:
        raise HTTPException(status_code=400, detail="Le mot de passe est trop long.")
    return password


def is_direct_local_request(request: Request) -> bool:
    if any(header in request.headers for header in _FORWARDED_HEADERS):
        return False
    if not request.client:
        return False
    if request.client.host in _LOCAL_HOSTS:
        return True
    if request.client.host == "testclient":
        return "PYTEST_CURRENT_TEST" in os.environ
    if os.getenv("SIRIUS_ALLOW_LAN_AUTH", "").strip() == "1":
        try:
            return ipaddress.ip_address(request.client.host).is_private
        except ValueError:
            return False
    return False


def _b64encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).decode("ascii").rstrip("=")


def _b64decode(value: str) -> bytes:
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


def _token(user_id: str, email: str, role: str, ttl: int, token_type: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "role": role,
        "type": token_type,
        "exp": int(time.time()) + ttl,
        "nonce": secrets.token_hex(8),
    }
    encoded = _b64encode(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))
    signature = _b64encode(hmac.new(_AUTH_SECRET, encoded.encode("ascii"), hashlib.sha256).digest())
    return f"{encoded}.{signature}"


def _decode_token(token: str, expected_type: str = "access") -> dict:
    try:
        encoded, signature = token.split(".", 1)
        expected = _b64encode(hmac.new(_AUTH_SECRET, encoded.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(signature, expected):
            raise ValueError("signature")
        payload = json.loads(_b64decode(encoded))
    except (ValueError, TypeError, UnicodeError, json.JSONDecodeError) as error:
        raise HTTPException(status_code=401, detail="Session invalide.") from error
    if payload.get("type") != expected_type or int(payload.get("exp") or 0) <= int(time.time()):
        raise HTTPException(status_code=401, detail="Session expirée.")
    return payload


def create_access_token(user_id, email: str | None = None, role: str = "user") -> str:
    if isinstance(user_id, dict):
        data = user_id
        user_id = data.get("user_id") or data.get("sub") or data.get("email") or LEGACY_UID
        email = data.get("email") or email or str(user_id)
        role = data.get("role") or role
    return _token(str(user_id), email or str(user_id), role, _ACCESS_TTL_SECONDS, "access")


def create_refresh_token(user_id, email: str | None = None, role: str = "user") -> str:
    if isinstance(user_id, dict):
        data = user_id
        user_id = data.get("user_id") or data.get("sub") or data.get("email") or LEGACY_UID
        email = data.get("email") or email or str(user_id)
        role = data.get("role") or role
    return _token(str(user_id), email or str(user_id), role, _REFRESH_TTL_SECONDS, "refresh")


def _public_user(document: dict) -> dict:
    email = document.get("email") or LEGACY_UID
    return {
        "email": email,
        "user_id": document.get("user_id") or email,
        "name": document.get("name") or email.split("@", 1)[0],
        "role": document.get("role") or "user",
        "company_id": document.get("company_id") or None,
        "provider": document.get("provider") or "email",
        "preferences": document.get("preferences") if isinstance(document.get("preferences"), dict) else {},
        "disabled": bool(document.get("disabled")),
        "mfa_enabled": bool(document.get("mfa_enabled")),
        "trial_started_at": document.get("trial_started_at"),
    }


def _configured_admin_email() -> str:
    return (os.getenv("ADMIN_EMAIL") or os.getenv("SIRIUS_LOCAL_EMAIL") or LEGACY_UID).strip().lower()


def _mfa_cipher():
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(_AUTH_SECRET).digest()))


def _encrypt_mfa_secret(secret: str) -> str:
    return _mfa_cipher().encrypt(secret.encode("ascii")).decode("ascii")


def _decrypt_mfa_secret(value: str) -> str:
    return _mfa_cipher().decrypt(value.encode("ascii")).decode("ascii")


def _mfa_valid(user: dict, code: str) -> bool:
    if not user.get("mfa_enabled"):
        return True
    try:
        secret = _decrypt_mfa_secret(user.get("mfa_secret_enc") or "")
        return pyotp.TOTP(secret).verify((code or "").strip(), valid_window=1)
    except (InvalidToken, ValueError):
        return False


def _set_cookies(response: Response, access_token: str, refresh_token: Optional[str] = None):
    options = {"httponly": True, "secure": True, "samesite": "strict", "path": "/"}
    response.set_cookie("access_token", access_token, max_age=_ACCESS_TTL_SECONDS, **options)
    if refresh_token:
        response.set_cookie("refresh_token", refresh_token, max_age=_REFRESH_TTL_SECONDS, **options)


NATIVE_SESSION_HEADER = "x-sirius-session"
NATIVE_REFRESH_HEADER = "x-sirius-refresh-token"


def _wants_native_session(request: Optional[Request]) -> bool:
    # L'app mobile (WebView https://localhost) ne rejoue pas les cookies de l'API :
    # elle conserve elle-même le refresh token dans son stockage privé.
    return bool(request and request.headers.get(NATIVE_SESSION_HEADER, "").lower() == "native")


async def _issue_session(response: Response, user: dict, db, request: Optional[Request] = None) -> dict:
    from provider_access import activate_trial
    user = await activate_trial(db, user)
    access = create_access_token(user)
    refresh = create_refresh_token(user)
    _set_cookies(response, access, refresh)
    session = {**_public_user(user), "access_token": access}
    if _wants_native_session(request):
        session["refresh_token"] = refresh
    return session


def _activity_datetime(value) -> datetime:
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if not isinstance(value, datetime):
        raise ValueError("Date de suivi absente ou invalide.")
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _inactivity_review(document: dict, now: datetime) -> dict:
    if document.get("role") == "admin":
        return {"status": "excluded", "reason": "Compte administrateur : examen distinct requis."}
    try:
        started = _activity_datetime(document.get("inactivity_tracking_started_at"))
        activity = _activity_datetime(document.get("last_activity") or started)
        reference = max(started, activity)
        due = reference.replace(
            year=reference.year + 1,
            day=min(reference.day, calendar.monthrange(reference.year + 1, reference.month)[1]),
        )
    except (ValueError, OverflowError) as exc:
        return {"status": "unknown", "reason": f"Suivi à vérifier : {exc}"}
    return {
        "status": "review_required" if now >= due else "observing",
        "review_after": due.isoformat(),
        "reason": "Examen humain requis ; aucune suppression automatique.",
    }


WS_BEARER_PROTOCOL = "sirius.bearer"


def websocket_bearer(connection) -> str:
    """Jeton transmis par Sec-WebSocket-Protocol : le navigateur ne permet pas d'en-tête Authorization sur un WebSocket."""
    offered = [part.strip() for part in (connection.headers.get("sec-websocket-protocol") or "").split(",")]
    if len(offered) >= 2 and offered[0] == WS_BEARER_PROTOCOL:
        return offered[1]
    return ""


def websocket_subprotocol(connection) -> str | None:
    """Le sous-protocole doit être renvoyé à l'acceptation, sinon le navigateur ferme la connexion."""
    return WS_BEARER_PROTOCOL if websocket_bearer(connection) else None


async def require_user(request: Request, db=None) -> dict:
    token = request.cookies.get("access_token") or ""
    if not token:
        authorization = request.headers.get("authorization") or ""
        if authorization.lower().startswith("bearer "):
            token = authorization[7:].strip()
    if not token:
        token = websocket_bearer(request)
    if not token:
        raise HTTPException(status_code=401, detail="Authentification requise.")
    payload = _decode_token(token)
    user = {"user_id": payload.get("sub"), "email": payload.get("email"), "role": payload.get("role") or "user"}
    if db is not None:
        stored = await db.users.find_one({"user_id": user["user_id"]})
        if not stored or stored.get("disabled"):
            raise HTTPException(status_code=401, detail="Compte indisponible.")
        stored_email = str(stored.get("email") or "").strip().lower()
        if stored_email == _configured_admin_email() and stored.get("role") != "admin":
            await db.users.update_one(
                {"user_id": user["user_id"]},
                {"$set": {"role": "admin", "updated_at": datetime.now(timezone.utc)}},
            )
            stored["role"] = "admin"
        from provider_access import activate_trial, bind_user
        seen_activity = stored.get("last_activity")
        tracking_started = stored.get("inactivity_tracking_started_at")
        stored = await activate_trial(db, stored)
        now = datetime.now(timezone.utc)
        updates = {"last_activity": now}
        if tracking_started is None:
            updates["inactivity_tracking_started_at"] = now
        # Compare-and-set against the first read: activate_trial may re-read newer concurrent activity.
        await db.users.update_one(
            {"user_id": user["user_id"], "last_activity": seen_activity},
            {"$set": updates},
        )
        public = _public_user(stored)
        bind_user(public)
        return public
    return _public_user(user)


async def resolve_user_id(request: Request, db=None) -> str:
    return (await require_user(request, db))["user_id"]


async def _ensure_unique_index(collection, field: str):
    """Upgrade a legacy non-unique user index without breaking startup."""
    if not hasattr(collection, "list_indexes"):
        await collection.create_index(field, unique=True)
        return
    indexes = await collection.list_indexes().to_list(None)
    expected_key = {field: 1}
    for index in indexes:
        if index.get("key") != expected_key:
            continue
        if index.get("unique"):
            return
        await collection.drop_index(index["name"])
        break
    await collection.create_index(field, unique=True)


async def seed_admin_and_indexes(db):
    await _ensure_unique_index(db.users, "email")
    await _ensure_unique_index(db.users, "user_id")
    await db.login_attempts.create_index("expires_at", expireAfterSeconds=0)
    await db.password_reset_codes.create_index("expires_at", expireAfterSeconds=0)
    admin_email = _configured_admin_email()
    admin_password = (os.getenv("ADMIN_PASSWORD") or os.getenv("SIRIUS_LOCAL_PASSWORD") or "").strip()
    existing = await db.users.find_one({"email": admin_email})
    now = datetime.now(timezone.utc)
    if existing:
        updates = {"role": "admin", "name": existing.get("name") or "Daniel", "updated_at": now}
        if admin_password and not _password_valid(admin_password, existing.get("password_hash") or ""):
            updates["password_hash"] = _password_hash(admin_password)
        await db.users.update_one({"email": admin_email}, {"$set": updates})
        return
    await db.users.insert_one({
        "user_id": f"user_{secrets.token_hex(12)}",
        "email": admin_email,
        "password_hash": _password_hash(admin_password or secrets.token_urlsafe(32)),
        "name": "Daniel",
        "role": "admin",
        "provider": "email",
        "preferences": {},
        "disabled": False,
        "created_at": now,
        "updated_at": now,
    })


async def _send_reset_email(email: str, code: str):
    host = (os.getenv("SIRIUS_SMTP_HOST") or "").strip()
    sender = (os.getenv("SIRIUS_SMTP_FROM") or os.getenv("SIRIUS_SMTP_USER") or "").strip()
    if not host or not sender:
        raise HTTPException(status_code=503, detail="Service email temporairement indisponible.")
    port = int(os.getenv("SIRIUS_SMTP_PORT") or "587")
    username = (os.getenv("SIRIUS_SMTP_USER") or "").strip()
    password = os.getenv("SIRIUS_SMTP_PASSWORD") or ""
    use_ssl = os.getenv("SIRIUS_SMTP_SSL", "").strip() == "1"
    message = EmailMessage()
    message["From"] = sender
    message["To"] = email
    message["Subject"] = "Votre code de récupération ΣIRIUS"
    message.set_content(
        f"Votre code de récupération ΣIRIUS est : {code}\n\n"
        "Ce code expire dans 10 minutes. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message."
    )

    def send():
        if use_ssl:
            client = smtplib.SMTP_SSL(host, port, timeout=20, context=ssl.create_default_context())
        else:
            client = smtplib.SMTP(host, port, timeout=20)
        with client:
            if not use_ssl:
                client.starttls(context=ssl.create_default_context())
            if username:
                client.login(username, password)
            client.send_message(message)

    try:
        await asyncio.to_thread(send)
    except (OSError, smtplib.SMTPException) as error:
        raise HTTPException(status_code=503, detail="Envoi du code impossible pour le moment.") from error


def make_auth_router(db):
    router = APIRouter(prefix="/auth", tags=["auth"])

    @router.post("/local-session")
    async def local_session(request: Request, response: Response):
        if not is_direct_local_request(request):
            raise HTTPException(status_code=403, detail="Session automatique réservée à la machine locale.")
        email = _configured_admin_email()
        user = await db.users.find_one({"email": email})
        if not user:
            raise HTTPException(status_code=503, detail="Compte administrateur non configuré.")
        if user.get("mfa_enabled"):
            raise HTTPException(status_code=401, detail="Code MFA requis.")
        return await _issue_session(response, user, db)

    @router.post("/local-login")
    async def local_login(data: LocalLoginRequest, request: Request, response: Response):
        if not is_direct_local_request(request):
            raise HTTPException(status_code=403, detail="Connexion locale réservée à la machine locale.")
        email = _configured_admin_email()
        user = await db.users.find_one({"email": email})
        if not user or user.get("disabled") or not _password_valid(data.password, user.get("password_hash") or ""):
            raise HTTPException(status_code=401, detail="Mot de passe local incorrect.")
        if not _mfa_valid(user, data.code):
            raise HTTPException(status_code=401, detail="Code MFA requis ou invalide.")
        return await _issue_session(response, user, db)

    @router.post("/register")
    async def register(data: RegisterRequest, response: Response, request: Request = None):
        email = _normalize_email(data.email)
        password = _validate_new_password(data.password)
        if await db.users.find_one({"email": email}):
            raise HTTPException(status_code=409, detail="Un compte existe déjà avec cette adresse.")
        now = datetime.now(timezone.utc)
        user = {
            "user_id": f"user_{secrets.token_hex(12)}",
            "email": email,
            "password_hash": _password_hash(password),
            "name": data.name.strip()[:120] or email.split("@", 1)[0],
            "role": "user",
            "provider": "email",
            "preferences": {},
            "disabled": False,
            "created_at": now,
            "updated_at": now,
        }
        await db.users.insert_one(user)
        return await _issue_session(response, user, db, request)

    @router.post("/login")
    async def login(data: LoginRequest, response: Response, request: Request = None):
        email = _normalize_email(data.email)
        identifier = f"login:{email}"
        now = datetime.now(timezone.utc)
        attempt = await db.login_attempts.find_one({"identifier": identifier})
        if attempt and attempt.get("count", 0) >= 5 and _activity_datetime(attempt.get("expires_at", now)) > now:
            raise HTTPException(status_code=429, detail="Trop de tentatives. Réessayez dans 15 minutes.")
        user = await db.users.find_one({"email": email})
        if not user or user.get("disabled") or not _password_valid(data.password, user.get("password_hash") or ""):
            count = int((attempt or {}).get("count") or 0) + 1
            await db.login_attempts.update_one(
                {"identifier": identifier},
                {"$set": {"count": count, "expires_at": now + timedelta(seconds=_LOCK_SECONDS)}},
                upsert=True,
            )
            raise HTTPException(status_code=401, detail="Email ou mot de passe incorrect.")
        if not _mfa_valid(user, data.code):
            raise HTTPException(status_code=401, detail="Code MFA requis ou invalide.")
        await db.login_attempts.delete_one({"identifier": identifier})
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"last_activity": now}})
        return await _issue_session(response, user, db, request)

    @router.post("/refresh")
    async def refresh_session(request: Request, response: Response):
        token = request.cookies.get("refresh_token") or request.headers.get(NATIVE_REFRESH_HEADER) or ""
        if not token:
            raise HTTPException(status_code=401, detail="Session expirée.")
        payload = _decode_token(token, "refresh")
        user = await db.users.find_one({"user_id": payload.get("sub"), "disabled": {"$ne": True}})
        if not user:
            raise HTTPException(status_code=401, detail="Compte indisponible.")
        return await _issue_session(response, user, db, request)

    @router.post("/password-reset/request")
    async def password_reset_request(data: PasswordResetRequest):
        email = _normalize_email(data.email)
        now = datetime.now(timezone.utc)
        existing = await db.password_reset_codes.find_one({"email": email})
        if existing and _activity_datetime(existing.get("requested_at", now)) > now - timedelta(seconds=60):
            raise HTTPException(status_code=429, detail="Veuillez attendre une minute avant de redemander un code.")
        user = await db.users.find_one({"email": email, "disabled": {"$ne": True}})
        if user:
            code = f"{secrets.randbelow(1_000_000):06d}"
            code_hash = hmac.new(_AUTH_SECRET, f"{email}:{code}".encode("utf-8"), hashlib.sha256).hexdigest()
            await db.password_reset_codes.update_one(
                {"email": email},
                {"$set": {
                    "email": email,
                    "code_hash": code_hash,
                    "attempts": 0,
                    "requested_at": now,
                    "expires_at": now + timedelta(seconds=_RESET_TTL_SECONDS),
                }},
                upsert=True,
            )
            await _send_reset_email(email, code)
        return {"ok": True, "message": "Si ce compte existe, un code vient d'être envoyé."}

    @router.post("/password-reset/confirm")
    async def password_reset_confirm(data: PasswordResetConfirm):
        email = _normalize_email(data.email)
        password = _validate_new_password(data.password)
        record = await db.password_reset_codes.find_one({"email": email})
        now = datetime.now(timezone.utc)
        if not record or _activity_datetime(record.get("expires_at", now)) <= now or int(record.get("attempts") or 0) >= 5:
            raise HTTPException(status_code=400, detail="Code invalide ou expiré.")
        expected = hmac.new(_AUTH_SECRET, f"{email}:{data.code.strip()}".encode("utf-8"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, record.get("code_hash") or ""):
            await db.password_reset_codes.update_one({"email": email}, {"$inc": {"attempts": 1}})
            raise HTTPException(status_code=400, detail="Code invalide ou expiré.")
        result = await db.users.update_one(
            {"email": email, "disabled": {"$ne": True}},
            {"$set": {"password_hash": _password_hash(password), "updated_at": now}},
        )
        await db.password_reset_codes.delete_one({"email": email})
        await db.login_attempts.delete_one({"identifier": f"login:{email}"})
        if not result.modified_count:
            raise HTTPException(status_code=400, detail="Code invalide ou expiré.")
        return {"ok": True}

    @router.get("/me")
    async def current_user(request: Request):
        return await require_user(request, db)

    @router.post("/logout")
    async def logout(response: Response):
        response.delete_cookie("access_token", path="/")
        response.delete_cookie("refresh_token", path="/")
        return {"ok": True}

    @router.post("/mfa/setup")
    async def mfa_setup(request: Request):
        user = await require_user(request, db)
        secret = pyotp.random_base32()
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"mfa_pending_secret_enc": _encrypt_mfa_secret(secret)}})
        uri = pyotp.TOTP(secret).provisioning_uri(name=user["email"], issuer_name="SIRIUS")
        return {"secret": secret, "otpauth_url": uri}

    @router.post("/mfa/enable")
    async def mfa_enable(data: MfaCodeRequest, request: Request):
        user = await require_user(request, db)
        stored = await db.users.find_one({"user_id": user["user_id"]})
        try:
            secret = _decrypt_mfa_secret(stored.get("mfa_pending_secret_enc") or "")
        except (InvalidToken, ValueError):
            raise HTTPException(status_code=400, detail="Commencez d'abord la configuration MFA.")
        if not pyotp.TOTP(secret).verify(data.code.strip(), valid_window=1):
            raise HTTPException(status_code=400, detail="Code MFA invalide.")
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"mfa_secret_enc": _encrypt_mfa_secret(secret), "mfa_enabled": True}, "$unset": {"mfa_pending_secret_enc": ""}})
        return {"ok": True, "mfa_enabled": True}

    @router.post("/mfa/disable")
    async def mfa_disable(data: MfaCodeRequest, request: Request):
        user = await require_user(request, db)
        stored = await db.users.find_one({"user_id": user["user_id"]})
        if not _mfa_valid(stored, data.code):
            raise HTTPException(status_code=400, detail="Code MFA invalide.")
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": {"mfa_enabled": False}, "$unset": {"mfa_secret_enc": "", "mfa_pending_secret_enc": ""}})
        return {"ok": True, "mfa_enabled": False}

    @router.get("/privacy/export")
    async def export_personal_data(request: Request):
        user = await require_user(request, db)
        user_id = user["user_id"]
        export = {"profile": {key: value for key, value in user.items() if key not in {"access_token", "password_hash"}}, "collections": {}}
        for collection_name in ("sirius_chats", "sirius_command_log", "local_memory", "episodic_memory", "user_files", "agora_deals", "consult_history", "themis_docs", "themis_clients", "payment_transactions", "enterprise_members", "enterprise_audit",
                                "sirius_budget_analyses", "sirius_budget_decisions", "sirius_lab_runs", "sirius_shadow_settings",
                                "sirius_action_runs", "sirius_action_steps", "sirius_action_controls",
                                "sirius_action_attempts", "sirius_action_events",
                                "sirius_initiative_settings", "sirius_action_proposals", "sirius_autonomy_sessions",
                                "sirius_phone_calls", "sirius_phone_settings", "sirius_phone_limits",
                                "sirius_meetings", "sirius_meeting_publications",
                                "sirius_zapier_keys", "sirius_zapier_hooks", "sirius_zapier_deliveries",
                                "sirius_whatsapp_bindings", "sirius_whatsapp_messages", "sirius_integration_actions",
                                "sirius_workspace_watches", "sirius_workspace_snapshots",
                                "sirius_alexa_connections", "sirius_tuya_devices", "sirius_tuya_commands",
                                "sirius_voice_identities",
                                "haccp_duerp",
                                "haccp_safety",
                                "haccp_sheets",
                                "sirius_work_dossiers", "sirius_work_entries", "sirius_veille_settings"):
            collection = getattr(db, collection_name, None)
            if collection is not None:
                projection = {"_id": 0, "control_url": 0} if collection_name == "sirius_phone_calls" else {"_id": 0}
                if collection_name == "sirius_zapier_keys":
                    projection["token_hash"] = 0
                elif collection_name == "sirius_zapier_hooks":
                    projection.update({"secret": 0, "target_url": 0})
                elif collection_name == "sirius_workspace_watches":
                    projection["secret_hash"] = 0
                elif collection_name == "sirius_alexa_connections":
                    projection.update({"access_hash": 0, "refresh_hash": 0})
                elif collection_name == "sirius_voice_identities":
                    # The routine archive contains consent/model metadata, never biometric vectors.
                    projection.update({"embedding": 0, "enrollment_token": 0})
                export["collections"][collection_name] = await collection.find({"user_id": user_id}, projection).to_list(10000)
        export["exported_at"] = datetime.now(timezone.utc).isoformat()
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("sirius-personal-data.json", json.dumps(export, ensure_ascii=False, default=str, indent=2))
        buffer.seek(0)
        return StreamingResponse(buffer, media_type="application/zip", headers={"Content-Disposition": 'attachment; filename="sirius-personal-data.zip"'})

    @router.delete("/privacy/account", status_code=202)
    async def delete_personal_account(body: PrivacyDeleteRequest, request: Request):
        user = await require_user(request, db)
        if not body.confirm:
            raise HTTPException(status_code=400, detail="Confirmation explicite requise.")
        return await request_account_deletion(
            db, user_id=user["user_id"], requested_by=user["user_id"],
        )

    @router.put("/profile")
    async def update_profile(data: dict, request: Request):
        user = await require_user(request, db)
        updates = {"updated_at": datetime.now(timezone.utc)}
        if isinstance(data.get("name"), str):
            updates["name"] = data["name"].strip()[:120]
        if isinstance(data.get("preferences"), dict):
            preferences = {**(user.get("preferences") or {}), **data["preferences"]}
            if "signature_name" in preferences:
                if not isinstance(preferences["signature_name"], str):
                    raise HTTPException(status_code=422, detail="Nom de signature invalide.")
                preferences["signature_name"] = preferences["signature_name"].strip()[:120]
                if not preferences["signature_name"]:
                    raise HTTPException(status_code=422, detail="Le nom de signature ne peut pas être vide.")
            if "signature_email" in preferences:
                signature_email = preferences["signature_email"]
                if (
                    not isinstance(signature_email, str)
                    or len(signature_email.strip()) > 254
                    or not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", signature_email.strip())
                ):
                    raise HTTPException(status_code=422, detail="Adresse de signature invalide.")
                preferences["signature_email"] = signature_email.strip().lower()
            updates["preferences"] = preferences
        await db.users.update_one({"user_id": user["user_id"]}, {"$set": updates})
        stored = await db.users.find_one({"user_id": user["user_id"]})
        return _public_user(stored)

    return router


def make_admin_router(db):
    router = APIRouter(prefix="/admin", tags=["admin"])

    async def require_admin(request: Request):
        user = await require_user(request, db)
        if user["role"] != "admin":
            raise HTTPException(status_code=403, detail="Accès administrateur requis.")
        return user

    @router.get("/users")
    async def list_users(request: Request):
        await require_admin(request)
        users = []
        now = datetime.now(timezone.utc)
        async for document in db.users.find({}):
            if document.get("inactivity_tracking_started_at") is None:
                await db.users.update_one(
                    {"user_id": document["user_id"], "inactivity_tracking_started_at": None},
                    {"$set": {"inactivity_tracking_started_at": now}},
                )
                document["inactivity_tracking_started_at"] = now
            user = _public_user(document)
            uid = user["user_id"]
            last_activity = _activity_datetime(document.get("last_activity") or document.get("created_at") or now)
            user["created_at"] = _activity_datetime(document.get("created_at") or now).isoformat()
            user["inactivity_review"] = _inactivity_review(document, now)
            deletion_request = await db.account_deletion_requests.find_one({"user_id": uid})
            user["deletion_request"] = (
                {"status": deletion_request["status"], "requested_at": deletion_request["requested_at"]}
                if deletion_request else None
            )
            user["activity"] = {
                "messages": await db.sirius_chats.count_documents({"user_id": uid}),
                "last_activity": int(last_activity.timestamp()),
                "facts": await db.local_memory.count_documents({"user_id": uid}),
                "deals": await db.agora_deals.count_documents({"user_id": uid}),
                "transactions": await db.payment_transactions.count_documents({"user_id": uid}),
                "themis_docs": await db.themis_docs.count_documents({"user_id": uid}),
                "themis_clients": await db.themis_clients.count_documents({"user_id": uid}),
            }
            users.append(user)
        return {"users": users, "total": len(users)}

    @router.put("/users/{user_id}/disable")
    async def disable_user(user_id: str, request: Request):
        await require_admin(request)
        stored = await db.users.find_one({"user_id": user_id})
        if not stored:
            raise HTTPException(status_code=404, detail="Compte introuvable.")
        deletion = await db.account_deletion_requests.find_one({"user_id": user_id})
        if deletion and stored.get("disabled"):
            raise HTTPException(status_code=409, detail="Demande de suppression ouverte : réactivation interdite avant examen.")
        await db.users.update_one({"user_id": user_id}, {"$set": {"disabled": not bool(stored.get("disabled"))}})
        return {"ok": True}

    @router.get("/users/{user_id}/deletion-plan")
    async def account_deletion_plan(user_id: str, request: Request):
        await require_admin(request)
        return await deletion_plan(db, user_id)

    @router.post("/users/{user_id}/finalize-deletion")
    async def complete_account_deletion(user_id: str, body: DeletionReview, request: Request):
        admin = await require_admin(request)
        if user_id == admin["user_id"]:
            raise HTTPException(status_code=400, detail="Le compte administrateur actif ne peut pas être supprimé.")
        return await finalize_account_deletion(db, user_id=user_id, review=body)

    @router.delete("/users/{user_id}", status_code=202)
    async def delete_user(user_id: str, request: Request):
        admin = await require_admin(request)
        if user_id == admin["user_id"]:
            raise HTTPException(status_code=400, detail="Le compte administrateur actif ne peut pas être supprimé.")
        return await request_account_deletion(
            db, user_id=user_id, requested_by=admin["user_id"],
        )

    return router
