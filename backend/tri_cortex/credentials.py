"""Cles BYOK des taches Vision differees, gardees en memoire seulement.

Le worker du Cerveau 3 tourne hors de la requete HTTP : la cle personnelle de l'utilisateur
est donc deposee ici le temps du traitement. Elle n'est jamais ecrite dans SQLite ; apres
expiration ou redemarrage, la tache reprend avec la cle du serveur.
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
        if keys:
            self._items[slot] = (now + self.ttl, dict(keys))
        self._prune(now)

    def peek(self, scope: str, digest: str) -> dict[str, str]:
        """Sans retrait : une reprise automatique de la meme tache retrouve la cle."""
        self._prune(time.monotonic())
        item = self._items.get((scope, digest))
        return dict(item[1]) if item else {}
