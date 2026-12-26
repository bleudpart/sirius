// © 2026 Daniel Partel – ΣIRIUS Assistant. Tous droits réservés. Toute reproduction, modification, distribution ou utilisation non autorisée est strictement interdite. Logiciel protégé par le droit d'auteur (Code de la propriété intellectuelle – France).
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GripHorizontal, Minus, Search, X } from "lucide-react";
import "./ModulesMenu.css";
import { WORK_MODULES, workModuleName } from "./workModules";
import useWheelWindow from "./useWheelWindow";
import MinimizedWindowPill from "./MinimizedWindowPill";

const DIRECTIONS = [
  { id: "all", label: "Tout découvrir" },
  { id: "organiser", label: "Organiser", items: ["planning", "gcal", "dossiers", "dossiers-pro", "documents", "memory", "memorymgr", "prime", "journal", "reveil", "productivity", "workspace-search"] },
  { id: "travailler", label: "Travailler", items: ["themis", "agora", "solon", "promethee", "workflows", "pricing", "supplier-orders", "audit", "haccp", "messaging", "enterprise", "analytics"] },
  { id: "creer", label: "Créer", items: ["architect", "plans", "photo3d", "trailer", "promo", "vision", "packager", "scripts", "dev", "capture-interface", "capture-region", "open-capture-folder"] },
  { id: "explorer", label: "Explorer", items: ["getting-started", "info-hub", "pantheon", "cortex", "nexus", "oracle", "nummarius", "locus", "atlas", "heracles", "cartographie", "mythos", "odysseia", "europeana", "espace", "pythagore", "news", "sport-coach", "spotify", "calliope", "files", "media-modules", "display", "media"] },
  { id: "systeme", label: "Système", items: ["privacy", "native-automation", "voice-profile", "reload", "connections", "argus", "keys", "faceid", "keraunos", "about", "hephaistos", "install", "admin"] },
  { id: "autres", label: "Autres", items: [] },
];
const FEATURED = ["themis", "promethee", "dossiers", "cortex", "haccp", "odysseia"];
const LEGACY_GROUPS = ["PANTHÉON", "OUTILS", "MÉDIAS", "SYSTÈME"];
const normalize = (text) => (text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[σς]/g, "s");

function directionFor(item) {
  const explicit = DIRECTIONS.find((direction) => direction.items?.includes(item.id));
  if (explicit) return explicit.id;
  return ({ "PANTHÉON": "explorer", "OUTILS": "travailler", "MÉDIAS": "creer", "SYSTÈME": "systeme" })[item.group || "OUTILS"] || "autres";
}

function describe(item) {
  const workModule = WORK_MODULES.find((module) => module.id === item.id);
  const [name, ...purpose] = item.label.split(" — ");
  return {
    functionLabel: workModule?.description || purpose.join(" — "),
    name: (workModule ? workModuleName(workModule.label) : name).replace(/\s*#$/, ""),
  };
}

function ModulesMenu({ open, onClose, items }) {
  const searchRef = useRef(null);
  const compactLayout = typeof window !== "undefined" && window.innerWidth <= 1023;
  const visibleItems = useMemo(() => compactLayout ? items.filter((item) => item.mobile !== false) : items, [compactLayout, items]);
  const groups = useMemo(() => {
    const present = [...new Set(visibleItems.map((item) => item.group || "OUTILS"))];
    return [...LEGACY_GROUPS.filter((group) => present.includes(group)), ...present.filter((group) => !LEGACY_GROUPS.includes(group))];
  }, [visibleItems]);
  const [selection, setSelection] = useState("all");
  const [query, setQuery] = useState("");
  const { minimized, setMinimized, windowProps } = useWheelWindow("modules");

  useEffect(() => {
    if (!open) return;
    setMinimized(false);
    setSelection("all");
    setQuery("");
    if (!compactLayout) {
      const timer = window.setTimeout(() => searchRef.current?.focus(), 0);
      return () => window.clearTimeout(timer);
    }
  }, [open, compactLayout, setMinimized]);

  if (!open || !visibleItems.length) return null;

  const q = normalize(query.trim());
  const availableDirections = DIRECTIONS.filter((direction) => direction.id === "all" || visibleItems.some((item) => directionFor(item) === direction.id));
  const shown = visibleItems.filter((item) => {
    if (q) return normalize(`${item.label} ${describe(item).functionLabel || ""} ${DIRECTIONS.find((direction) => direction.id === directionFor(item))?.label || ""}`).includes(q);
    if (selection === "all") return true;
    if (selection.startsWith("group:")) return (item.group || "OUTILS") === selection.slice(6);
    return directionFor(item) === selection;
  });
  if (!q && selection === "all") {
    shown.sort((a, b) => {
      const rank = (item) => {
        const index = FEATURED.indexOf(item.id);
        return index < 0 ? FEATURED.length : index;
      };
      return rank(a) - rank(b);
    });
  }
  const selectionLabel = selection.startsWith("group:") ? selection.slice(6) : DIRECTIONS.find((direction) => direction.id === selection)?.label;
  const select = (value) => { setSelection(value); setQuery(""); };
  const onKeyDown = (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      if (query) setQuery("");
      else onClose();
      return;
    }
    if ((event.key === "ArrowRight" || event.key === "ArrowLeft") && !(event.target === searchRef.current && query)) {
      event.preventDefault();
      const current = availableDirections.findIndex((direction) => direction.id === selection);
      const offset = event.key === "ArrowRight" ? 1 : -1;
      select(availableDirections[(Math.max(current, 0) + offset + availableDirections.length) % availableDirections.length].id);
    }
  };

  if (minimized) {
    return createPortal(
      <div className="modwheel-overlay is-minimized" data-testid="modules-menu" onKeyDown={onKeyDown}>
        <MinimizedWindowPill label="MODULES" onRestore={() => setMinimized(false)} onClose={onClose}
          restoreProps={{ "data-testid": "modules-menu-restore", title: "Rouvrir le menu des modules" }} />
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="modwheel-overlay" data-testid="modules-menu"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }} onKeyDown={onKeyDown}>
      <div className="modwheel module-discovery" role="dialog" aria-modal="true" aria-labelledby="module-discovery-title" {...windowProps}>
        <span className="modwheel-grip" aria-hidden="true" title="Glisser pour déplacer · double-clic pour recentrer"><GripHorizontal size={16} /></span>
        <button type="button" className="modwheel-min" onClick={() => setMinimized(true)} data-testid="modules-menu-minimize" aria-label="Réduire le menu des modules" title="Réduire"><Minus size={16} /></button>
        <button type="button" className="modwheel-close" onClick={onClose} data-testid="modules-menu-close" aria-label="Fermer le menu des modules" title="Fermer (Échap)"><X size={16} /></button>

        <div className="module-discovery-scroll">
          <header className="module-discovery-header">
            <span className="module-discovery-brand">✦ ΣIRIUS · EXPLORER</span>
            <span className="module-discovery-count">{visibleItems.length} modules à découvrir</span>
          </header>
          <section className="module-discovery-hero">
            <div>
              <span className="module-discovery-kicker">VOTRE UNIVERS DE POSSIBILITÉS</span>
              <h2 id="module-discovery-title">Une idée ? Explorons-la ensemble.</h2>
              <p>Organiser votre activité, créer ou découvrir : choisissez votre point de départ.</p>
              <label className="module-discovery-search">
                <Search size={18} aria-hidden="true" />
                <input ref={searchRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                  placeholder="Je cherche à…" aria-label="Rechercher un module" data-testid="modules-menu-search" />
              </label>
            </div>
            <span className="module-discovery-orb" aria-hidden="true">Σ</span>
          </section>

          <div className="module-discovery-section-heading">
            <div><h3>Choisissez votre direction</h3><p>Toutes les capacités restent accessibles.</p></div>
            <button type="button" className="module-discovery-catalogue" onClick={() => select("all")}>Catalogue complet</button>
          </div>
          <nav className="module-discovery-filters" aria-label="Explorer les modules par besoin">
            {availableDirections.map((direction) => <button key={direction.id} type="button"
              className={selection === direction.id && !q ? "is-selected" : ""}
              aria-pressed={selection === direction.id && !q} onClick={() => select(direction.id)}
              data-testid={`modules-menu-direction-${direction.id}`}>{direction.label}</button>)}
          </nav>
          <details className="module-discovery-legacy">
            <summary>Parcourir les catégories d’origine</summary>
            <nav className="module-discovery-filters" aria-label="Catégories d’origine">
              {groups.map((group) => <button key={group} type="button"
                className={selection === `group:${group}` && !q ? "is-selected" : ""}
                aria-pressed={selection === `group:${group}` && !q}
                onClick={() => select(`group:${group}`)} data-testid={`modules-menu-group-${group}`}>{group}</button>)}
            </nav>
          </details>

          <h3 className="module-discovery-results" aria-live="polite">
            {q ? "Résultats de recherche" : selection === "all" ? "Quelques portes d’entrée · tous les modules" : selectionLabel} · {shown.length}
          </h3>
          <div className="module-discovery-grid">
            {shown.length === 0 && <p className="module-discovery-empty">Aucun module ne correspond à cette recherche.</p>}
            {shown.map((item) => {
              const Icon = item.Icon;
              const { functionLabel, name } = describe(item);
              return <button type="button" key={item.id} className={`module-discovery-card ${item.active ? "is-active" : ""}`}
                onClick={() => { item.run(); onClose(); }} data-testid={`modules-menu-item-${item.id}`} title={item.label}>
                <span className="module-discovery-card-top"><span className="module-discovery-icon"><Icon size={20} aria-hidden="true" /></span>
                  <span className="module-discovery-name">{name}</span></span>
                {functionLabel && <span className="module-discovery-purpose">{functionLabel}</span>}
                <span className="module-discovery-action">{item.active ? "Ouvrir · actif" : "Découvrir →"}</span>
              </button>;
            })}
          </div>
          <div className="module-discovery-footer"><strong>✦ Et si vous alliez plus loin ?</strong>
            <p>Parcourez le catalogue complet ou recherchez directement ce dont vous avez besoin.</p></div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default memo(ModulesMenu);
