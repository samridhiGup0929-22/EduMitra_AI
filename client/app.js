import {
  clearAuthSession,
  formatAuthError,
  getCurrentStudent,
  getStoredToken,
  loginStudent,
  registerStudent,
  storeAuthSession
} from "./auth-api.js";

const translations = {
  en: {
    language: "Language", eyebrow: "WELCOME TO YOUR LEARNING SPACE", title: "Welcome back",
    subtitle: "Pick up where your curiosity left off.", login: "Log in", signup: "Create account",
    name: "Full name", namePlaceholder: "How should we call you?", email: "Email address",
    password: "Password", forgot: "Forgot password?", passwordPlaceholder: "Enter your password",
    confirm: "Confirm password", confirmPlaceholder: "Re-enter your password", passwordHint: "Use at least 8 characters.",
    terms: 'I agree to the <a href="#" class="inline-link">Terms of Service</a> and <a href="#" class="inline-link">Privacy Policy</a>.',
    resetTitle: "Reset password", resetSubtitle: "Password reset is not available yet.",
    sendReset: "Send reset link",
    secure: "Your learning journey is yours. Always.", passwordsMismatch: "Your passwords do not match.",
    termsRequired: "Please agree to the terms to create an account.", showPassword: "Show password",
    hidePassword: "Hide password", backLogin: "Back to log in", darkMode: "Dark mode", lightMode: "Light mode",
    copyright: "Made for curious minds"
  },
  hi: {
    language: "भाषा", eyebrow: "आपकी सीखने की जगह में आपका स्वागत है", title: "वापस स्वागत है",
    subtitle: "जहाँ आपकी जिज्ञासा रुकी थी, वहीं से आगे बढ़ें।", login: "लॉग इन", signup: "खाता बनाएं",
    name: "पूरा नाम", namePlaceholder: "हम आपको किस नाम से बुलाएं?", email: "ईमेल पता",
    password: "पासवर्ड", forgot: "पासवर्ड भूल गए?", passwordPlaceholder: "अपना पासवर्ड दर्ज करें",
    confirm: "पासवर्ड की पुष्टि करें", confirmPlaceholder: "पासवर्ड फिर से दर्ज करें", passwordHint: "कम से कम 8 अक्षर इस्तेमाल करें।",
    terms: 'मैं <a href="#" class="inline-link">सेवा की शर्तों</a> और <a href="#" class="inline-link">गोपनीयता नीति</a> से सहमत हूं।',
    resetTitle: "पासवर्ड रीसेट करें", resetSubtitle: "खाते में वापस जाने के लिए हम आपको एक लिंक भेजेंगे।",
    sendReset: "रीसेट लिंक भेजें", resetSent: "यदि इस ईमेल से खाता जुड़ा है, तो आपको जल्द ही रीसेट लिंक मिलेगा।",
    demo: "यह केवल फ्रंटएंड डेमो है; खाता लॉगिन अभी जुड़ा नहीं है।",
    secure: "आपकी सीखने की यात्रा हमेशा आपकी है।", loginNotice: "लॉगिन को प्रमाणीकरण सेवा से जोड़ना बाकी है।",
    signupNotice: "पंजीकरण को प्रमाणीकरण सेवा से जोड़ना बाकी है।", passwordsMismatch: "आपके पासवर्ड मेल नहीं खाते।",
    termsRequired: "खाता बनाने के लिए कृपया शर्तों से सहमत हों।", showPassword: "पासवर्ड दिखाएं",
    hidePassword: "पासवर्ड छिपाएं", backLogin: "लॉगिन पर वापस जाएं", darkMode: "डार्क मोड", lightMode: "लाइट मोड",
    copyright: "जिज्ञासु मन के लिए"
  },
  es: {
    language: "Idioma", eyebrow: "TE DAMOS LA BIENVENIDA A TU ESPACIO DE APRENDIZAJE", title: "Qué bueno verte",
    subtitle: "Retoma el aprendizaje donde quedó tu curiosidad.", login: "Iniciar sesión", signup: "Crear cuenta",
    name: "Nombre completo", namePlaceholder: "¿Cómo te llamamos?", email: "Correo electrónico",
    password: "Contraseña", forgot: "¿Olvidaste tu contraseña?", passwordPlaceholder: "Escribe tu contraseña",
    confirm: "Confirmar contraseña", confirmPlaceholder: "Vuelve a escribir tu contraseña", passwordHint: "Usa al menos 8 caracteres.",
    terms: 'Acepto los <a href="#" class="inline-link">Términos del servicio</a> y la <a href="#" class="inline-link">Política de privacidad</a>.',
    resetTitle: "Restablecer contraseña", resetSubtitle: "Te enviaremos un enlace para recuperar el acceso a tu cuenta.",
    sendReset: "Enviar enlace", resetSent: "Si existe una cuenta con este correo, recibirás un enlace en breve.",
    demo: "Esta vista previa es una demostración; el acceso a la cuenta aún no está conectado.",
    secure: "Tu camino de aprendizaje siempre es tuyo.", loginNotice: "El inicio de sesión está listo para conectarse a un servicio de autenticación.",
    signupNotice: "El registro está listo para conectarse a un servicio de autenticación.", passwordsMismatch: "Las contraseñas no coinciden.",
    termsRequired: "Acepta los términos para crear una cuenta.", showPassword: "Mostrar contraseña",
    hidePassword: "Ocultar contraseña", backLogin: "Volver al inicio de sesión", darkMode: "Modo oscuro", lightMode: "Modo claro",
    copyright: "Hecho para mentes curiosas"
  },
  fr: {
    language: "Langue", eyebrow: "BIENVENUE DANS TON ESPACE D'APPRENTISSAGE", title: "Ravi de te revoir",
    subtitle: "Reprends là où ta curiosité t'a mené.", login: "Se connecter", signup: "Créer un compte",
    name: "Nom complet", namePlaceholder: "Comment devons-nous t'appeler ?", email: "Adresse e-mail",
    password: "Mot de passe", forgot: "Mot de passe oublié ?", passwordPlaceholder: "Saisis ton mot de passe",
    confirm: "Confirmer le mot de passe", confirmPlaceholder: "Saisis à nouveau ton mot de passe", passwordHint: "Utilise au moins 8 caractères.",
    terms: "J'accepte les <a href=\"#\" class=\"inline-link\">Conditions d'utilisation</a> et la <a href=\"#\" class=\"inline-link\">Politique de confidentialité</a>.",
    resetTitle: "Réinitialiser le mot de passe", resetSubtitle: "Nous t'enverrons un lien pour retrouver l'accès à ton compte.",
    sendReset: "Envoyer le lien", resetSent: "Si un compte existe pour cet e-mail, tu recevras bientôt un lien.",
    demo: "Cette page est une démonstration ; la connexion au compte n'est pas encore activée.",
    secure: "Ton parcours d'apprentissage t'appartient, toujours.", loginNotice: "La connexion est prête à être reliée à un service d'authentification.",
    signupNotice: "L'inscription est prête à être reliée à un service d'authentification.", passwordsMismatch: "Les mots de passe ne correspondent pas.",
    termsRequired: "Accepte les conditions pour créer un compte.", showPassword: "Afficher le mot de passe",
    hidePassword: "Masquer le mot de passe", backLogin: "Retour à la connexion", darkMode: "Mode sombre", lightMode: "Mode clair",
    copyright: "Fait pour les esprits curieux"
  }
};

const authMessages = {
  en: {
    demo: "Sign in or create your student account to continue.",
    signingIn: "Signing in…",
    creatingAccount: "Creating account…",
    loginSuccess: "You’re signed in.",
    signupSuccess: "Your account is ready.",
    resetUnavailable: "Password reset is not available yet.",
    logout: "Log out",
    sessionExpired: "Your session has expired. Please log in again.",
    logoutSuccess: "You have been logged out."
  },
  hi: {
    demo: "आगे बढ़ने के लिए लॉग इन करें या अपना छात्र खाता बनाएं।",
    signingIn: "लॉग इन हो रहा है…",
    creatingAccount: "खाता बनाया जा रहा है…",
    loginSuccess: "आप लॉग इन हैं।",
    signupSuccess: "आपका खाता तैयार है।",
    resetUnavailable: "पासवर्ड रीसेट अभी उपलब्ध नहीं है।",
    logout: "लॉग आउट",
    sessionExpired: "आपका सत्र समाप्त हो गया है। कृपया फिर से लॉग इन करें।",
    logoutSuccess: "आप लॉग आउट हो गए हैं।"
  },
  es: {
    demo: "Inicia sesión o crea tu cuenta de estudiante para continuar.",
    signingIn: "Iniciando sesión…",
    creatingAccount: "Creando cuenta…",
    loginSuccess: "Has iniciado sesión.",
    signupSuccess: "Tu cuenta está lista.",
    resetUnavailable: "El restablecimiento de contraseña aún no está disponible.",
    logout: "Cerrar sesión",
    sessionExpired: "Tu sesión ha caducado. Inicia sesión de nuevo.",
    logoutSuccess: "Has cerrado sesión."
  },
  fr: {
    demo: "Connecte-toi ou crée ton compte étudiant pour continuer.",
    signingIn: "Connexion…",
    creatingAccount: "Création du compte…",
    loginSuccess: "Tu es connecté·e.",
    signupSuccess: "Ton compte est prêt.",
    resetUnavailable: "La réinitialisation du mot de passe n'est pas encore disponible.",
    logout: "Se déconnecter",
    sessionExpired: "Ta session a expiré. Reconnecte-toi.",
    logoutSuccess: "Tu es déconnecté·e."
  }
};

const elements = {
  language: document.querySelector("#language-select"),
  form: document.querySelector("#auth-form"),
  submitButton: document.querySelector("#submit-button"),
  spinner: document.querySelector("#submit-spinner"),
  title: document.querySelector("#form-title"),
  subtitle: document.querySelector("#form-subtitle"),
  eyebrow: document.querySelector("#form-eyebrow"),
  loginTab: document.querySelector("#login-tab"),
  signupTab: document.querySelector("#signup-tab"),
  nameField: document.querySelector("#name-field"),
  name: document.querySelector("#name"),
  nameLabel: document.querySelector("#name-label"),
  emailLabel: document.querySelector("#email-label"),
  passwordLabel: document.querySelector("#password-label"),
  confirmField: document.querySelector("#confirm-field"),
  confirmLabel: document.querySelector("#confirm-label"),
  confirmPassword: document.querySelector("#confirm-password"),
  password: document.querySelector("#password"),
  passwordHint: document.querySelector("#password-hint"),
  email: document.querySelector("#email"),
  forgot: document.querySelector("#forgot-button"),
  termsField: document.querySelector("#terms-field"),
  terms: document.querySelector("#terms"),
  termsCopy: document.querySelector("#terms-copy"),
  submit: document.querySelector("#submit-label"),
  message: document.querySelector("#form-message"),
  logout: document.querySelector("#logout-button"),
  backLogin: document.querySelector("#back-login"),
  demo: document.querySelector("#demo-note"),
  secure: document.querySelector("#secure-copy"),
  copyright: document.querySelector(".copyright")
};

let mode = "login";
let language = "en";
let theme = "light";

function clearMessage() {
  elements.message.textContent = "";
  elements.message.classList.remove("is-error");
}

function setMessage(message, isError = false) {
  elements.message.textContent = message;
  elements.message.classList.toggle("is-error", isError);
}

function setLoading(isLoading) {
  const copy = authMessages[language];
  elements.submitButton.disabled = isLoading;
  elements.loginTab.disabled = isLoading;
  elements.signupTab.disabled = isLoading;
  elements.spinner.classList.toggle("is-hidden", !isLoading);
  elements.submitButton.querySelector(".button-arrow").classList.toggle("is-hidden", isLoading);
  elements.submit.textContent = isLoading
    ? mode === "signup" ? copy.creatingAccount : copy.signingIn
    : mode === "signup" ? translations[language].signup : mode === "reset" ? translations[language].sendReset : translations[language].login;
}

function render() {
  const copy = translations[language];
  const isSignup = mode === "signup";
  const isReset = mode === "reset";
  document.documentElement.lang = language;

  elements.eyebrow.textContent = copy.eyebrow;
  elements.title.textContent = isReset ? copy.resetTitle : isSignup ? copy.signup : copy.title;
  elements.subtitle.textContent = isReset
    ? authMessages[language].resetUnavailable
    : isSignup ? copy.signup : copy.subtitle;
  elements.loginTab.textContent = copy.login;
  elements.signupTab.textContent = copy.signup;
  elements.forgot.textContent = copy.forgot;
  elements.loginTab.classList.toggle("is-active", mode === "login");
  elements.signupTab.classList.toggle("is-active", isSignup);
  elements.loginTab.setAttribute("aria-selected", String(mode === "login"));
  elements.signupTab.setAttribute("aria-selected", String(isSignup));
  document.querySelector(".mode-switch").classList.toggle("is-hidden", isReset);
  elements.backLogin.classList.toggle("is-hidden", !isReset);
  elements.backLogin.textContent = copy.backLogin;

  elements.nameField.classList.toggle("is-hidden", !isSignup);
  elements.confirmField.classList.toggle("is-hidden", !isSignup);
  elements.termsField.classList.toggle("is-hidden", !isSignup);
  elements.passwordHint.classList.toggle("is-hidden", !isSignup);
  elements.forgot.classList.toggle("is-hidden", isSignup || isReset);
  document.querySelector("#password-field").classList.toggle("is-hidden", isReset);
  elements.password.required = !isReset;
  elements.name.required = isSignup;
  elements.confirmPassword.required = isSignup;
  elements.terms.required = false;
  elements.password.autocomplete = isSignup ? "new-password" : "current-password";
  elements.nameLabel.textContent = copy.name;
  elements.name.placeholder = copy.namePlaceholder;
  elements.emailLabel.textContent = copy.email;
  elements.passwordLabel.textContent = copy.password;
  elements.password.placeholder = copy.passwordPlaceholder;
  elements.passwordHint.textContent = copy.passwordHint;
  elements.confirmLabel.textContent = copy.confirm;
  elements.confirmPassword.placeholder = copy.confirmPlaceholder;
  elements.termsCopy.innerHTML = copy.terms;
  elements.submit.textContent = isReset ? copy.sendReset : isSignup ? copy.signup : copy.login;
  elements.demo.textContent = authMessages[language].demo;
  elements.logout.textContent = authMessages[language].logout;
  elements.secure.textContent = copy.secure;
  elements.copyright.innerHTML = `© ${new Date().getFullYear()} EduMitra <span>·</span> ${copy.copyright}`;
  document.querySelector(".language-picker select").setAttribute("aria-label", copy.language);
  document.querySelector(".language-picker .visually-hidden").textContent = copy.language;
  document.querySelector("#password-toggle").setAttribute("aria-label", copy.showPassword);
  document.querySelector("#password-toggle").title = copy.showPassword;
  const themeLabel = theme === "dark" ? copy.darkMode : copy.lightMode;
  const themeAction = theme === "dark" ? copy.lightMode : copy.darkMode;
  document.querySelector("#theme-label").textContent = themeLabel;
  document.querySelector("#theme-toggle").setAttribute("aria-label", themeAction);
  document.querySelector("#theme-toggle").title = themeAction;
  elements.email.autocomplete = "email";
  elements.email.type = "email";
  clearMessage();
}

window.eduMitraAuthUi = {
  setLoading,
  setMessage,
  getMessage: (key) => authMessages[language][key]
};

function changeMode(nextMode) {
  mode = nextMode;
  elements.form.reset();
  elements.password.type = "password";
  render();
}

elements.language.addEventListener("change", (event) => {
  language = event.target.value;
  render();
});
elements.loginTab.addEventListener("click", () => changeMode("login"));
elements.signupTab.addEventListener("click", () => changeMode("signup"));
elements.forgot.addEventListener("click", () => changeMode("reset"));
elements.backLogin.addEventListener("click", () => changeMode("login"));
document.querySelector("#theme-toggle").addEventListener("click", () => {
  theme = theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  render();
});
document.querySelector("#password-toggle").addEventListener("click", (event) => {
  const visible = elements.password.type === "password";
  elements.password.type = visible ? "text" : "password";
  const label = visible ? translations[language].hidePassword : translations[language].showPassword;
  event.currentTarget.setAttribute("aria-label", label);
  event.currentTarget.title = label;
});

elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  clearMessage();

  if (!elements.form.reportValidity()) return;

  if (mode === "reset") {
    setMessage(authMessages[language].resetUnavailable, true);
    return;
  }

  const isSignup = mode === "signup";
  if (isSignup) {
    if (elements.password.value !== elements.confirmPassword.value) {
      setMessage(translations[language].passwordsMismatch, true);
      elements.confirmPassword.focus();
      return;
    }
    if (!elements.terms.checked) {
      setMessage(translations[language].termsRequired, true);
      elements.terms.focus();
      return;
    }
  }

  const credentials = {
    email: elements.email.value.trim(),
    password: elements.password.value
  };
  if (isSignup) credentials.name = elements.name.value.trim();

  setLoading(true);
  (isSignup ? registerStudent(credentials) : loginStudent(credentials))
    .then((session) => {
      storeAuthSession(session);
      elements.logout.classList.remove("is-hidden");
      setMessage(isSignup ? authMessages[language].signupSuccess : authMessages[language].loginSuccess);
    })
    .catch((error) => setMessage(formatAuthError(error), true))
    .finally(() => setLoading(false));
});

elements.logout.addEventListener("click", () => {
  clearAuthSession();
  elements.logout.classList.add("is-hidden");
  elements.form.reset();
  mode = "login";
  render();
  setMessage(authMessages[language].logoutSuccess);
});

render();

if (getStoredToken()) {
  getCurrentStudent()
    .then(() => {
      elements.logout.classList.remove("is-hidden");
      setMessage(authMessages[language].loginSuccess);
    })
    .catch((error) => {
      if (error.status === 401) {
        clearAuthSession();
        setMessage(authMessages[language].sessionExpired, true);
      } else {
        setMessage(formatAuthError(error), true);
      }
    });
}
