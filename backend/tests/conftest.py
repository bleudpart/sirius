import os

# Anciens tests de bout en bout : ils envoient des requêtes HTTP à un serveur déjà lancé et lisent
# /app/frontend/.env, l'environnement hébergé d'origine. Ils ne sont pas des tests unitaires et
# n'entrent dans la suite qu'avec SIRIUS_LIVE_SERVER_TESTS=1 et REACT_APP_BACKEND_URL renseigné.
LIVE_SERVER_TESTS = [
    "backend_test.py",
    "test_agora_news_mythos.py",
    "test_haccp.py",
    "test_home_assistant.py",
    "test_iteration30_features.py",
    "test_iteration31_ergonomics.py",
    "test_iteration32_sirius_hud.py",
    "test_iteration33_new_features.py",
    "test_iteration35_auth.py",
    "test_iteration36_auth_payments.py",
    "test_iteration37_security_isolation.py",
    "test_iteration38_themis_admin.py",
    "test_iteration40_intent.py",
    "test_iteration41_vision_intent.py",
    "test_iteration42_webagent_voice.py",
    "test_sirius_backend.py",
    "test_sirius_brain.py",
    "test_sirius_memory.py",
    "test_sirius_new_features.py",
    "test_sirius_profile_and_tts.py",
    "test_sirius_reset.py",
    "test_sirius_stt.py",
    "test_themis.py",
]

collect_ignore = [] if os.environ.get("SIRIUS_LIVE_SERVER_TESTS") == "1" else LIVE_SERVER_TESTS
