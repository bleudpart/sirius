// © 2026 Daniel Partel – ΣIRIUS Assistant. Tous droits réservés. Toute reproduction, modification, distribution ou utilisation non autorisée est strictement interdite. Logiciel protégé par le droit d'auteur (Code de la propriété intellectuelle – France).
import { useCallback, useEffect, useRef, useState } from "react";
import { X, CheckCircle2, AlertTriangle, Loader2, FolderCheck, ListTodo } from "lucide-react";
import useWindowGesture, { isPrimaryGesture } from "./windowGesture";

const ACTIVITY_VISIBLE_MS = 30000;

export default function TaskWindows({ tasks, onClose }) {
  const visibleTasks = [...tasks].reverse().slice(0, 12);
  const panelRef = useRef(null);
  const gesture = useWindowGesture();
  const hideTimerRef = useRef(null);
  const previousTasksRef = useRef(new Map());
  const [isVisible, setIsVisible] = useState(false);

  const scheduleHide = useCallback(() => {
    clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setIsVisible(false), ACTIVITY_VISIBLE_MS);
  }, []);

  useEffect(() => () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    previousTasksRef.current.clear();
  }, []);

  useEffect(() => {
    const previous = previousTasksRef.current;
    const shouldShow = tasks.some((task) => !previous.has(task.id)
      || (previous.get(task.id) !== task.status && task.status !== "running"));
    previousTasksRef.current = new Map(tasks.map((task) => [task.id, task.status]));

    if (!tasks.length) {
      clearTimeout(hideTimerRef.current);
      setIsVisible(false);
      return;
    }
    if (shouldShow) {
      setIsVisible(true);
      scheduleHide();
    }
  }, [tasks, scheduleHide]);

  const startDrag = (event) => {
    if (!isPrimaryGesture(event) || event.target.closest("button")) return;
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    panel.classList.add("dragging");
    const move = (pointerEvent) => {
      panel.style.left = `${Math.min(Math.max(8, pointerEvent.clientX - offsetX), Math.max(8, window.innerWidth - rect.width - 8))}px`;
      panel.style.top = `${Math.min(Math.max(58, pointerEvent.clientY - offsetY), Math.max(58, window.innerHeight - 60))}px`;
      panel.style.transform = "none";
    };
    const stop = () => {
      panel.classList.remove("dragging");
    };
    gesture(event, { element: panel, onMove: move, onEnd: stop });
  };

  const startResize = (event) => {
    if (!isPrimaryGesture(event)) return;
    const panel = panelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const startWidth = rect.width;
    const startHeight = rect.height;
    panel.style.left = `${rect.left}px`;
    panel.style.top = `${rect.top}px`;
    panel.style.transform = "none";
    panel.classList.add("dragging");
    const move = (pointerEvent) => {
      const maxWidth = window.innerWidth - rect.left - 8;
      const maxHeight = window.innerHeight - rect.top - 8;
      panel.style.width = `${Math.min(maxWidth, Math.max(320, startWidth + pointerEvent.clientX - startX))}px`;
      panel.style.height = `${Math.min(maxHeight, Math.max(180, startHeight + pointerEvent.clientY - startY))}px`;
    };
    const stop = () => {
      panel.classList.remove("dragging");
    };
    gesture(event, { element: panel, onMove: move, onEnd: stop });
    event.stopPropagation();
  };

  const closeActivity = () => {
    clearTimeout(hideTimerRef.current);
    setIsVisible(false);
  };

  if (!tasks.length) return null;
  if (!isVisible) return (
    <button type="button" className="task-console-reopen" data-testid="task-console-reopen"
      aria-label={`Afficher l'activité ΣIRIUS : ${tasks.length} tâche${tasks.length > 1 ? "s" : ""} suivie${tasks.length > 1 ? "s" : ""}`}
      onClick={() => { setIsVisible(true); scheduleHide(); }}>
      <ListTodo size={15} aria-hidden="true" /> Activité <span>{tasks.length}</span>
    </button>
  );

  return (
    <section ref={panelRef} className="web-window task-window task-console" data-testid="task-console"
      onPointerDownCapture={scheduleHide} onFocusCapture={scheduleHide}>
      <header className="ww-bar" onPointerDown={startDrag} title="Glisser pour déplacer la console">
        <ListTodo size={13} />
        <div className="ww-titles">
          <span className="ww-title">ACTIVITÉ ΣIRIUS</span>
          <span className="ww-url">{tasks.filter((task) => task.status === "running").length} TÂCHE(S) EN COURS · {tasks.length} SUIVIE(S)</span>
        </div>
        <button onClick={closeActivity} title="Masquer l'activité" aria-label="Masquer l'activité" data-testid="task-console-close" disabled={!tasks.length}>
          <X size={13} />
        </button>
      </header>
      <div className="task-console-list">
        {!visibleTasks.length && <p className="task-console-empty">Aucune tâche en cours. Les analyses, recherches et résultats de ΣIRIUS apparaîtront ici.</p>}
        {visibleTasks.map((task) => {
          const badge = task.status === "done" ? "TERMINÉ" : task.status === "error" ? "ERREUR" : "EN COURS";
          return (
            <article className={`task-console-row task-${task.status}`} key={task.id} data-testid={`task-window-${task.id}`}>
              <div className="task-console-head">
                <strong>{task.titre}</strong>
                <span className={`tw-badge tw-${task.status}`} data-testid={`task-window-status-${task.id}`}>
                  {task.status === "running" && <Loader2 size={10} className="tw-spin" />}
                  {task.status === "done" && <CheckCircle2 size={10} />}
                  {task.status === "error" && <AlertTriangle size={10} />}
                  {badge}
                </span>
                <button onClick={() => onClose(task.id)} title="Retirer du suivi" data-testid={`task-window-close-${task.id}`}><X size={12} /></button>
              </div>
              {task.steps.slice(-3).map((step, index) => <div className={`tw-step tw-step-${step.state}`} key={index}><i /><span>{step.label}</span></div>)}
              {task.result?.texte && <p className="task-console-result">{task.result.texte}</p>}
              {task.result?.legende && <p className="task-console-caption">{task.result.legende}</p>}
              {task.archive && <p className="task-console-caption"><FolderCheck size={11} /> Archivé : {task.archive}</p>}
            </article>
          );
        })}
      </div>
      <div className="ww-resize task-console-resize" onPointerDown={startResize} title="Redimensionner" data-testid="task-console-resize" />
    </section>
  );
}
