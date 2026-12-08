"""Factures et bons de livraison : lecture documentaire, pas reception physique."""
from typing import Annotated, Literal
from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_serializer, field_validator, model_validator
from schemas.finance import Quantity
from schemas.haccp import CategorieProduit, EtiquetteVisionOutput

Text = Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=255)]


class DeliveryLine(BaseModel):
    model_config = ConfigDict(extra="forbid")
    produit: Text | None = None
    lot: Annotated[str, StringConstraints(strict=True, min_length=1, max_length=128)] | None = None
    categorie: CategorieProduit = "Non classé"
    quantite: Annotated[Quantity, Field(gt=0)] | None = None
    unite: Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=30)] | None = None
    reference_fournisseur: Text | None = None
    prix_unitaire: Annotated[Quantity, Field(ge=0)] | None = None
    unite_prix: Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=30)] | None = None
    montant_ligne: Annotated[Quantity, Field(ge=0)] | None = None
    base_prix: Literal["HT", "TTC", "inconnue"] = "inconnue"

    @field_validator("categorie", mode="before")
    @classmethod
    def known_category(cls, value):
        return EtiquetteVisionOutput.categorie_connue(value)

    @field_serializer("quantite")
    def serialize_quantity(self, value):
        return format(value, "f") if value is not None else None

    @field_serializer("prix_unitaire", "montant_ligne")
    def serialize_price(self, value):
        return format(value, "f") if value is not None else None


class DeliveryDocument(BaseModel):
    model_config = ConfigDict(extra="forbid")
    type_document: Literal["facture", "bon_livraison", "inconnu"]
    fournisseur: Text | None = None
    reference: Text | None = None
    date_document: date | None = None
    lignes: list[DeliveryLine] = Field(default_factory=list, max_length=200)
    incertitudes: list[Text] = Field(default_factory=list, max_length=30)

    @field_validator("date_document", mode="before")
    @classmethod
    def explicit_date(cls, value):
        return EtiquetteVisionOutput.date_explicite(value)


class DeliveryDocumentResponse(DeliveryDocument):
    id: str
    restaurant_name: str
    created_at: datetime
    chemin_photo: str
    photo_sha256: str


class SupplierPriceConfirmationLine(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    source_line_index: int = Field(ge=0, lt=200)
    supplier_name: Text
    product_name: Text
    product_reference: Text | None = None
    quantity: Annotated[Quantity, Field(gt=0)] | None = None
    quantity_unit: Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=30)] | None = None
    unit_price: Annotated[Quantity, Field(ge=0)]
    price_unit: Annotated[str, StringConstraints(strict=True, strip_whitespace=True, min_length=1, max_length=30)]
    price_basis: Literal["HT", "TTC", "inconnue"]

    @field_serializer("quantity", "unit_price")
    def serialize_decimal(self, value):
        return format(value, "f") if value is not None else None


class SupplierPriceConfirmation(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    document_id: UUID
    restaurant_name: Text
    lines: list[SupplierPriceConfirmationLine] = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def unique_source_lines(self):
        indexes = [line.source_line_index for line in self.lines]
        if len(set(indexes)) != len(indexes):
            raise ValueError("Une ligne du document ne peut être confirmée qu’une fois.")
        return self


class SupplierPriceHistoryEntry(BaseModel):
    id: UUID
    source_document_id: UUID
    source_line_index: int
    restaurant_name: str
    supplier_name: str
    product_name: str
    product_reference: str | None
    quantity: str | None
    quantity_unit: str | None
    unit_price: str
    price_unit: str
    price_basis: Literal["HT", "TTC", "inconnue"]
    document_date: date | None
    confirmed_at: datetime
    previous_unit_price: str | None = None
    change_percent: str | None = None


class ReceptionEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    restaurant_name: str
    date: date
    origine_date: Literal["document", "photo"]
    categorie: CategorieProduit
    produit: str | None
    quantite: str | None
    unite: str | None
    lot: str | None
    source: Literal["facture", "bon_livraison", "etiquette"]
    reference: str | None
    fournisseur: str | None


class ReceptionEntryPage(BaseModel):
    restaurant_name: str
    annee: int
    mois: int | None
    annees: list[int]
    offset: int
    limit: int
    total: int
    items: list[ReceptionEntry]
