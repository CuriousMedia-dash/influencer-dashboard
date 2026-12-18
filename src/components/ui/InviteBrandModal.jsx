import { useState } from "react";
import Modal from "./Modal";
import { supabase } from "../../lib/supabaseClient";
import { useToast } from "../../hooks/useToast";
import { useAuth } from "../../hooks/useAuth";
import { getFunctionErrorMessage } from "../../utils/functionError";
import { logActivity } from "../../utils/activityLog";

/**
 * One-click brand invite: adds them to the brand allow-list and emails
 * their set-password link through Resend (hyper-action Edge Function).
 * If the email can't go, the link is shown with Copy / Open in Outlook
 * so the invite never dead-ends. The brand always picks their own
 * password.
 */
export default function InviteBrandModal({ open, onClose }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(null);
  const showToast = useToast();
  const { user } = useAuth();

  async function copyLink() {
    if (!success?.link) return;
    try {
      await navigator.clipboard.writeText(success.link);
      showToast("Link copied", true);
    } catch {
      showToast("Couldn't copy — select the link and copy it manually", false);
    }
  }

  // mailto: rules learned the hard way — never percent-encode the address,
  // and never use URLSearchParams (it turns spaces into "+").
  function openOutlookDraft() {
    if (!success) return;
    const href =
      `mailto:${success.to}` +
      `?subject=${encodeURIComponent(success.subject)}` +
      `&body=${encodeURIComponent(success.text)}`;
    window.location.href = href;
  }

  function handleClose() {
    setName("");
    setEmail("");
    setError("");
    setSuccess(null);
    onClose();
  }

  async function handleInvite() {
    if (!email.trim() || !name.trim()) return;
    setSubmitting(true);
    setError("");
    setSuccess(null);
    try {
      // Calling by "hyper-action" (not "invite-brand") on purpose — that's
      // this function's actual URL slug in Supabase. Renaming it in the
      // dashboard only changes the display label, not the real routing
      // address, so the invoke call has to match the address.
      const { data, error: fnError } = await supabase.functions.invoke("hyper-action", {
        body: { email: email.trim(), name: name.trim(), redirectTo: window.location.origin },
      });
      if (fnError || data?.error) {
        throw new Error(await getFunctionErrorMessage(fnError, data));
      }

      // mailed=false means the brand is listed and their link exists, but
      // the email itself didn't go — so hand the link over instead of
      // failing.
      setSuccess({
        mailed: Boolean(data?.mailed),
        alreadyExisted: Boolean(data?.alreadyExisted),
        link: data?.link || "",
        mailError: data?.mailError || "",
        subject: data?.subject || "Your Curious Media brand dashboard access",
        text: data?.text || "",
        to: email.trim(),
      });
      showToast(
        data?.mailed
          ? "Invite sent — they'll get an email to set their password"
          : "Brand added — copy their link or open it in Outlook",
        true
      );
      logActivity(user, "brand_invited", { email: email.trim(), name: name.trim() });
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Invite a brand contact"
      description="They'll get an email to set their own password. Once that's done, this email can log in and open any Brand Dashboard link you send them — for any campaign, not just one."
      maxWidth={440}
    >
      <label className="mb-1.5 block text-xs font-medium" style={{ color: "var(--ink2)" }}>
        Brand contact's name
      </label>
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="e.g. Priya Sharma"
        className="mb-4 w-full rounded-[8px] border px-3 py-2.5 text-xs outline-none"
        style={{ borderColor: "var(--ln)", color: "var(--ink)" }}
        autoFocus
      />

      <label className="mb-1.5 block text-xs font-medium" style={{ color: "var(--ink2)" }}>
        Brand's email
      </label>
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="contact@brandcompany.com"
        className="mb-4 w-full rounded-[8px] border px-3 py-2.5 text-xs outline-none"
        style={{ borderColor: "var(--ln)", color: "var(--ink)" }}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleInvite();
        }}
      />

      {error && (
        <div
          className="mb-4 rounded-[10px] border p-3 text-xs"
          style={{ borderColor: "rgba(224,82,75,.3)", background: "rgba(224,82,75,.06)", color: "#E0524B" }}
        >
          {error}
        </div>
      )}

      {success && success.mailed && (
        <div
          className="mb-4 rounded-[10px] border p-3 text-xs font-medium"
          style={{ borderColor: "rgba(43,174,102,.3)", background: "rgba(43,174,102,.06)", color: "#2BAE66" }}
        >
          {success.alreadyExisted
            ? "This email already had an account. Sent them a link to set a new password."
            : "Invite sent. They'll get an email with a link to set their password."}
        </div>
      )}

      {success && !success.mailed && (
        <div
          className="mb-4 rounded-[10px] border p-3 text-xs"
          style={{ borderColor: "rgba(232,160,32,.35)", background: "rgba(232,160,32,.07)", color: "var(--ink)" }}
        >
          <div className="mb-2 font-medium">
            Brand added, but the email didn't send. Send them this link yourself so they can set their password:
          </div>
          <input
            readOnly
            value={success.link}
            onFocus={(e) => e.target.select()}
            className="mb-2 w-full rounded-[6px] border px-2 py-1.5 text-[11px] outline-none"
            style={{ borderColor: "var(--ln)", color: "var(--ink2)" }}
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={copyLink}
              className="rounded-[6px] border px-3 py-1.5 text-[11px] font-medium"
              style={{ borderColor: "var(--ln)", color: "var(--ink)" }}
            >
              Copy link
            </button>
            <button
              type="button"
              onClick={openOutlookDraft}
              className="rounded-[6px] border px-3 py-1.5 text-[11px] font-medium"
              style={{ borderColor: "var(--ln)", color: "var(--ink)" }}
            >
              Open in Outlook
            </button>
          </div>
          {success.mailError && (
            <div className="mt-2 text-[10px]" style={{ color: "var(--ink2)" }}>
              Reason: {success.mailError}
            </div>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleInvite}
          disabled={submitting || !email.trim() || !name.trim()}
          className="flex-1 rounded-[7px] py-2.5 text-xs font-semibold text-white disabled:opacity-60"
          style={{ background: "var(--am)" }}
        >
          {submitting ? "Sending\u2026" : "Send invite"}
        </button>
        <button
          type="button"
          onClick={handleClose}
          className="rounded-[7px] border px-3.5 py-2.5 text-xs"
          style={{ borderColor: "var(--ln)", color: "var(--ink2)" }}
        >
          Close
        </button>
      </div>
    </Modal>
  );
}