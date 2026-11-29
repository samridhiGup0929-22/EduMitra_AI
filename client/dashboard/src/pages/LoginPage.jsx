import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { formatAuthError } from "../services/authService.js";
import { useAuth } from "../auth/AuthContext.jsx";

function setFormMessage(frameDocument, text, isError = false) {
  const authUi = frameDocument.defaultView?.eduMitraAuthUi;
  if (authUi) {
    authUi.setMessage(text, isError);
    return;
  }

  const message = frameDocument.querySelector("#form-message");
  if (!message) return;
  message.textContent = text;
  message.classList.toggle("is-error", isError);
}

function setFormLoading(frameDocument, isLoading) {
  frameDocument.defaultView?.eduMitraAuthUi?.setLoading(isLoading);
}

function getTranslatedMessage(frameDocument, key, fallback) {
  return frameDocument.defaultView?.eduMitraAuthUi?.getMessage(key) || fallback;
}

export default function LoginPage() {
  const frameRef = useRef(null);
  const [integrationError, setIntegrationError] = useState("");
  const { login, register } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const iframe = frameRef.current;
    if (!iframe) {
      setIntegrationError("The existing login page could not be opened.");
      return undefined;
    }

    let attachedForm;
    let submitHandler;

    const attachFormHandler = () => {
      const frameDocument = iframe.contentDocument;
      if (!frameDocument) {
        setIntegrationError("The existing login page could not be opened.");
        return;
      }

      const form = frameDocument.querySelector("#auth-form");
      if (!form) {
        setIntegrationError("The existing login form could not be found.");
        return;
      }

      setIntegrationError("");
      submitHandler = async (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();

        if (!form.reportValidity()) return;

        const email = frameDocument.querySelector("#email")?.value.trim() ?? "";
        const password = frameDocument.querySelector("#password")?.value ?? "";
        const isReset = frameDocument.querySelector(".mode-switch")?.classList.contains("is-hidden");
        const isSignup = frameDocument.querySelector("#signup-tab")?.getAttribute("aria-selected") === "true";

        if (isReset) {
          setFormMessage(
            frameDocument,
            getTranslatedMessage(frameDocument, "resetUnavailable", "Password reset is not available yet."),
            true
          );
          return;
        }

        if (isSignup) {
          const confirmPassword = frameDocument.querySelector("#confirm-password")?.value ?? "";
          if (password !== confirmPassword) {
            setFormMessage(
              frameDocument,
              getTranslatedMessage(frameDocument, "passwordsMismatch", "Your passwords do not match."),
              true
            );
            frameDocument.querySelector("#confirm-password")?.focus();
            return;
          }
          if (!frameDocument.querySelector("#terms")?.checked) {
            setFormMessage(
              frameDocument,
              getTranslatedMessage(frameDocument, "termsRequired", "Please agree to the terms to create an account."),
              true
            );
            frameDocument.querySelector("#terms")?.focus();
            return;
          }
        }

        setFormLoading(frameDocument, true);
        try {
          if (isSignup) {
            const name = frameDocument.querySelector("#name")?.value.trim() ?? "";
            await register({ name, email, password });
          } else {
            await login({ email, password });
          }

          const destination = location.state?.from?.pathname || "/dashboard";
          navigate(destination, { replace: true });
        } catch (error) {
          setFormMessage(frameDocument, formatAuthError(error), true);
        } finally {
          setFormLoading(frameDocument, false);
        }
      };

      form.addEventListener("submit", submitHandler, true);
      attachedForm = form;
    };

    const onFrameLoad = () => attachFormHandler();
    iframe.addEventListener("load", onFrameLoad);
    if (iframe.contentDocument?.querySelector("#auth-form")) attachFormHandler();

    return () => {
      iframe.removeEventListener("load", onFrameLoad);
      if (attachedForm && submitHandler) {
        attachedForm.removeEventListener("submit", submitHandler, true);
      }
    };
  }, [location.state, login, navigate, register]);

  return (
    <main className="min-h-screen bg-slate-950">
      {integrationError ? (
        <div className="mx-auto max-w-lg px-6 py-20 text-center text-sm text-rose-200" role="alert">
          {integrationError}
        </div>
      ) : (
        <iframe
          ref={frameRef}
          className="block h-screen min-h-[620px] w-full border-0"
          src="/legacy-login/index.html"
          title="EduMitra login and registration"
          onError={() => setIntegrationError("The existing login page could not be loaded.")}
        />
      )}
    </main>
  );
}
