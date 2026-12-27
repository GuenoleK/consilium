import { useEffect, useRef, useState } from "react";
import type { AuthorizationRequest, ConsiliumTask } from "@consilium/core";
import { useTranslation } from "../../../../i18n";
import "./AuthorizationBubble.scss";

type Decision = "approved" | "rejected";
interface DecisionRequest { id: string; title: string; details: string; note?: string; resolve: (decision: Decision) => Promise<boolean>; }
interface AnsweredRequest { request: DecisionRequest; decision: Decision; leaving: boolean; }

const ANSWER_MS = 800;
const LEAVE_MS = 320;

interface AuthorizationBubbleProps {
  requests: AuthorizationRequest[];
  tasks: ConsiliumTask[];
  onResolve: (authorizationId: string, decision: Decision) => Promise<boolean>;
  onResolveApproval: (taskId: string, approvalId: string, decision: Decision, note?: string) => Promise<boolean>;
}

/** Everything that waits for the user's yes or no. The answer takes the place of the buttons, then the sheet fades. */
export function AuthorizationBubble({ requests, tasks, onResolve, onResolveApproval }: AuthorizationBubbleProps) {
  const { t } = useTranslation();
  const [answered, setAnswered] = useState<AnsweredRequest[]>([]);
  const timersRef = useRef<number[]>([]);
  useEffect(() => () => timersRef.current.forEach((timer) => window.clearTimeout(timer)), []);

  const pending: DecisionRequest[] = [
    ...requests.filter((request) => request.status === "pending").map((request) => ({
      id: request.id,
      title: t("authorizationBubble.request", { name: request.requestedByName, action: request.action }),
      details: request.details,
      resolve: (decision: Decision) => onResolve(request.id, decision),
    })),
    ...tasks.filter((task) => !task.archivedAt).flatMap((task) => task.approvals.filter((approval) => approval.status === "pending").map((approval) => ({
      id: approval.id,
      title: approval.action,
      details: approval.details,
      note: t(approval.riskLevel === "restricted" ? "authorizationBubble.task.sensitive" : "authorizationBubble.task.normal", { title: task.title }),
      resolve: (decision: Decision) => onResolveApproval(task.id, approval.id, decision, decision === "rejected" ? t("authorizationBubble.rejectedNote") : undefined),
    }))),
  ];
  const visible = [...pending, ...answered.map(({ request }) => request).filter((request) => !pending.some(({ id }) => id === request.id))];
  if (!visible.length) return null;

  const answer = async (request: DecisionRequest, decision: Decision) => {
    const forget = () => setAnswered((current) => current.filter((entry) => entry.request.id !== request.id));
    setAnswered((current) => [...current, { request, decision, leaving: false }]);
    if (!await request.resolve(decision)) {
      forget();
      return;
    }
    timersRef.current.push(
      window.setTimeout(() => setAnswered((current) => current.map((entry) => entry.request.id === request.id ? { ...entry, leaving: true } : entry)), ANSWER_MS),
      window.setTimeout(forget, ANSWER_MS + LEAVE_MS),
    );
  };

  return <section className="authorization-bubble" aria-label={t("authorizationBubble.label")} aria-live="polite">
    {visible.map((request) => {
      const given = answered.find((entry) => entry.request.id === request.id);
      return <article className={`authorization-bubble__request${given?.leaving ? " authorization-bubble__request--leaving" : ""}`} key={request.id}>
        <div className="authorization-bubble__content">
          <h2>{request.title}</h2>
          {request.details && <p>{request.details}</p>}
          {request.note && <small>{request.note}</small>}
        </div>
        {given
          ? <strong className={`authorization-bubble__answer authorization-bubble__answer--${given.decision}`} role="status">{t(`authorizationBubble.answer.${given.decision}`)}</strong>
          : <div className="authorization-bubble__actions">
            <button type="button" className="authorization-bubble__reject" onClick={() => void answer(request, "rejected")}>{t("authorizationBubble.reject")}</button>
            <button type="button" className="authorization-bubble__approve" onClick={() => void answer(request, "approved")}>{t("authorizationBubble.approve")}</button>
          </div>}
      </article>;
    })}
  </section>;
}
