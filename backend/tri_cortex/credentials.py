"""Cles BYOK des taches Vision differees, gardees en memoire seulement.

Le worker du Cerveau 3 tourne hors de la requete HTTP : la cle personnelle de l'utilisateur
est donc deposee ici le temps du traitement. Elle n'est jamais ecrite dans SQLite.
Un depot vide signifie « envoi direct sans cle personnelle » : la cle du serveur reste permise.
Sans depot (redemarrage, expiration), peek renvoie None et la tache attend la cle de l'utilisateur ;
elle ne reprend jamais en silence avec la cle du serveur. Une relance manuelle exige une cle personnelle
(TriCortexOrchestrator.retry) ; une cle refusee par le fournisseur est retiree d'ici (forget).
"""
import time
from collections import OrderedDict


class EphemeralKeys:
    def __init__(self, ttl: float = 600, limit: int = 256):
        self.ttl, self.limit = ttl, limit
        self._items: OrderedDict[tuple[str, str], tuple[float, dict[str, str]]] = OrderedDict()

    def _prune(self, now: float) -> None:
        for slot, (expires, _) in list(self._items.items()):
            if expires <= now:
                del self._items[slot]
        while len(self._items) > self.limit:
            self._items.popitem(last=False)

    def put(self, scope: str, digest: str, keys: dict[str, str]) -> None:
        now = time.monotonic()
        slot = (scope, digest)
        self._items.pop(slot, None)
        self._items[slot] = (now + self.ttl, {name: key for name, key in keys.items() if key})
        self._prune(now)

    def forget(self, scope: str, digest: str) -> None:
        self._items.pop((scope, digest), None)

    def peek(self, scope: str, digest: str) -> dict[str, str] | None:
        """Sans retrait : une reprise automatique de la meme tache retrouve la cle."""
        self._prune(time.monotonic())
        item = self._items.get((scope, digest))
        return dict(item[1]) if item else None
