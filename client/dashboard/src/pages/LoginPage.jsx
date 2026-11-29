import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";

function setFormMessage(document, text, isError = false) {
  const message = document.querySelector("#form-message");
  if (!message) return;
  message.textContent = text;
  message.classList.toggle("is-error", isError);
}

export default function LoginPage() {
  const frameRef = useRef(null);
  const [integrationError, setIntegrationError] = useState("");
  const { login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const frameDocument = frameRef.current?.contentDocument;
    if (!frameDocument) {
      setIntegrationError("The existing login page could not be opened.");
      return undefined;
    }

    const form = frameDocument.querySelector("#auth-form");
    if (!form) {
      setIntegrationError("The existing login form could not be found.");
      return undefined;
    }

    const handleSubmit = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();

      if (!form.reportValidity()) return;

      const email = frameDocument.querySelector("#email")?.value ?? "";
      const password = frameDocument.querySelector("#password")?.value ?? "";
      const isReset = frameDocument.querySelector(".mode-switch")?.classList.contains("is-hidden");
      const isSignup = frameDocument.querySelector("#signup-tab")?.getAttribute("aria-selected") === "true";

      if (isReset) {
        setFormMessage(frameDocument, "This is a demo. No password reset email was sent.");
        return;
      }

      if (isSignup) {
        const confirmPassword = frameDocument.querySelector("#confirm-password")?.value ?? "";
        if (password !== confirmPassword) {
          setFormMessage(frameDocument, "Your passwords do not match.", true);
          frameDocument.querySelector("#confirm-password")?.focus();
          return;
        }
        if (!frameDocument.querySelector("#terms")?.checked) {
          setFormMessage(frameDocument, "Please agree to the terms to create an account.", true);
          frameDocument.querySelector("#terms")?.focus();
          return;
        }
      }

      try {
        const name = isSignup ? frameDocument.querySelector("#name")?.value ?? "" : "";
        login({ email, password, name });
        const destination = location.state?.from?.pathname || "/dashboard";
        navigate(destination, { replace: true });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to start the demo session.";
        setFormMessage(frameDocument, message, true);
      }
    };

    form.addEventListener("submit", handleSubmit, true);
    return () => form.removeEventListener("submit", handleSubmit, true);
  }, [location.state, login, navigate]);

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
