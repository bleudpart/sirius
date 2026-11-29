"""Sorties critiques echangees entre les cerveaux et leurs agents.

Les sorties d'un modele (routage HERMES, lecture Vision) sont validees ici avant d'atteindre
le HUD. Une sortie invalide n'est jamais corrigee en silence : l'appelant reprend son repli
existant. Les alertes de marge et le resume HACCP sont calcules par le Cerveau 2, sans modele.
"""
import re
from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING, Annotated, Literal

from pydantic import (
    BaseModel, BeforeValidator, ConfigDict, Field, StrictBool, StringConstraints, TypeAdapter, ValidationError,
    field_validator,
)

if TYPE_CHECKING:
    from schemas.haccp import EtiquetteVisionOutput
    from tri_cortex.schemas import PriceAuditResult


class _LlmOutput(BaseModel):
    """Champs connus seulement ; les champs ajoutes par un modele sont ignores, jamais transmis."""
    model_config = ConfigDict(extra="ignore", frozen=True, str_strip_whitespace=True)


class _Computed(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)


Say = Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=300)]
# Fenetres reellement ouvrables par le HUD (prompt HERMES, moduleRegistry.js, windowController.js).
# Toute autre cible renvoyee par le Cerveau 1 est refusee et bascule sur la conversation.
KnownModule = Literal[
    "about", "admin", "agora", "analytics", "architect", "argus", "atlas", "audit", "calliope", "cartographie",
    "connections", "cortex", "dev", "display", "documents", "dossiers", "enterprise", "espace", "europeana",
    "faceid", "files", "gallery", "gcal", "haccp", "hephaistos", "heracles", "install", "journal", "keraunos",
    "keys", "locus", "media", "memory", "memorymgr", "messaging", "mythos", "news", "nexus", "nummarius",
    "odysseia", "oracle", "outlook", "outlook_agenda", "outlook_read", "packager", "pantheon", "photo3d",
    "planning", "plans", "pricing", "prime", "privacy", "productivity", "promethee", "promo", "pythagore",
    "reveil", "scripts", "setup", "solon", "spotify", "themis", "trailer", "vision", "workflows",
]
ModuleId = Annotated[KnownModule, BeforeValidator(lambda v: v.strip().lower() if isinstance(v, str) else v)]


class ModuleRoute(_LlmOutput):
    action: Literal["open_module", "close_module", "minimize_module"]
    target: ModuleId
    say: Say | None = None


class SilentRoute(_LlmOutput):
    action: Literal["minimize_all", "stop_reading"]


class SpokenRoute(_LlmOutput):
    action: Literal["stop_music", "play_music", "spotify", "daily_briefing"]
    say: Say | None = None
    query: Annotated[str, StringConstraints(strict=True, max_length=2000)] | None = None


class GeneralRoute(_LlmOutput):
    action: Literal["general"]
    query: Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=2000)]


RoutingDecision = Annotated[ModuleRoute | SilentRoute | SpokenRoute | GeneralRoute, Field(discriminator="action")]
_ROUTING = TypeAdapter(RoutingDecision)


def validate_routing(data: object, prompt: str) -> dict | None:
    """Decision HERMES typee, ou None pour laisser le repli conversationnel prendre le relais."""
    if isinstance(data, dict) and data.get("action") == "general" and not data.get("query") and prompt:
        data = {**data, "query": prompt}
    try:
        return _ROUTING.validate_python(data).model_dump(exclude_none=True)
    except ValidationError:
        return None


class HaccpExtraction(_Computed):
    """Resume produit/lot/date d'une etiquette, derive par le Cerveau 2 de la lecture validee."""
    produit: Annotated[str, StringConstraints(min_length=1, max_length=255)] | None
    lot: Annotated[str, StringConstraints(min_length=1, max_length=128)] | None
    dlc_ou_ddm: date | None
    type_date: Literal["DLC", "DDM", "inconnue"]
    champs_a_verifier: list[str] = Field(default_factory=list, max_length=14)
    lecture_complete: StrictBool
    requires_human_review: Literal[True] = True

    @classmethod
    def from_label(cls, label: "EtiquetteVisionOutput") -> "HaccpExtraction":
        def readable(value: str) -> str | None:
            return None if value.strip().upper() == "ILLISIBLE" else value

        produit, lot = readable(label.nom_produit), readable(label.numero_lot)
        complete = bool(produit and lot and label.dlc_ou_ddm and label.type_date != "inconnue"
                        and not label.champs_incertains)
        return cls(
            produit=produit, lot=lot, dlc_ou_ddm=label.dlc_ou_ddm, type_date=label.type_date,
            champs_a_verifier=list(label.champs_incertains), lecture_complete=complete,
        )


class MarginAlert(_Computed):
    """Alerte de marge calculee en Decimal par le Cerveau 2 ; aucune ecriture comptable."""
    severity: Literal["info", "attention", "critique"]
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    price_change_percent: Decimal | None
    food_cost_delta_ht: Decimal
    food_cost_after_percent: Decimal | None
    contribution_margin_after_ht: Decimal
    break_even_after_ht: Decimal | None
    message: str = Field(min_length=1, max_length=300)
    accounting_written: Literal[False] = False
    requires_human_review: Literal[True] = True

    @classmethod
    def from_audit(cls, report: "PriceAuditResult") -> "MarginAlert":
        if report.contribution_margin_after_ht <= 0:
            severity = "critique"
            message = ("Marge sur couts variables nulle ou negative apres variation : "
                       "verifier prix de vente et fournisseur.")
        elif report.food_cost_delta_ht > 0:
            severity = "attention"
            percent = f" ({report.price_change_percent} %)" if report.price_change_percent is not None else ""
            message = f"Cout matiere en hausse de {report.food_cost_delta_ht} {report.currency} HT{percent}."
        else:
            severity = "info"
            message = "Aucune hausse du cout matiere sur cette reference."
        return cls(
            severity=severity, currency=report.currency, price_change_percent=report.price_change_percent,
            food_cost_delta_ht=report.food_cost_delta_ht, food_cost_after_percent=report.food_cost_after_percent,
            contribution_margin_after_ht=report.contribution_margin_after_ht,
            break_even_after_ht=report.break_even_after_ht, message=message,
        )


_SENTENCE_END = re.compile(r"(?<=[.!?…])\s+(?=\S)")
MAX_SPOKEN_SENTENCES = 2


def sentences(text: str) -> list[str]:
    return [part for part in _SENTENCE_END.split(" ".join((text or "").split())) if part]


class SupportVoiceAction(_Computed):
    """Etape d'auto-support dite a voix haute : une fiche connue, deux phrases au maximum."""
    sheet_id: str = Field(pattern=r"^[a-z0-9-]{1,40}$")
    say: str = Field(min_length=1, max_length=400)
    window_id: str | None = Field(default=None, pattern=r"^[a-z0-9_-]{1,64}$")
    awaiting_confirmation: StrictBool
    trimmed: StrictBool = False

    @field_validator("sheet_id")
    @classmethod
    def known_sheet(cls, value: str) -> str:
        from self_support import HELP_SHEET_IDS

        if value not in HELP_SHEET_IDS:
            raise ValueError("Fiche d'auto-support inconnue.")
        return value

    @field_validator("say")
    @classmethod
    def spoken_length(cls, value: str) -> str:
        if len(sentences(value)) > MAX_SPOKEN_SENTENCES:
            raise ValueError("Deux phrases maximum a l'oral.")
        return value
