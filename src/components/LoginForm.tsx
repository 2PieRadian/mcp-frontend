import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import GoogleButton from "./GoogleButton";
import FloatingLabelInput from "./FloatingLabelInput";
import PrimaryButton from "./PrimaryButton";
import ErrorMessage from "./ErrorMessage";
import FormFooterLink from "./FormFooterLink";
import AuthImage from "./AuthImage";
import ForgotPasswordModal from "./ForgotPasswordModal";
import { BACKEND_URL, getAvatarUrl } from "../lib/api";
import { setStoredAuthToken } from "../lib/authStorage";
import { rememberRedirectForOAuth } from "../lib/loginRedirect";
import { queueLoginSuccessToast } from "../lib/loginSuccessToast";

type LoginFormProps = {
  /** Where to send the user after successful login (from ?redirect= or location.state). */
  returnTo?: string;
};

export default function LoginForm({ returnTo = "/" }: LoginFormProps) {
  const { t } = useTranslation("common");
  const navigate = useNavigate();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);

  const handleLogin = async (event?: React.FormEvent<HTMLFormElement>) => {
    if (event) {
      event.preventDefault();
    }

    setError(null);

    if (!email || !password) {
      setError("All fields are required");
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch(`${BACKEND_URL}/api/v1/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email,
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data?.message || "Failed to login");
      }

      const { user, token } = data;

      if (token) {
        setStoredAuthToken(token);
      }

      // Map backend user shape to AuthUser
      const avatarValue = user.avatar || user.avatarUrl;

      login({
        id: user.id != null ? String(user.id) : undefined,
        expertId:
          typeof user.expert?.id === "number"
            ? user.expert.id
            : user.expertId != null
              ? Number(user.expertId)
              : undefined,
        email: user.email,
        name: user.name,
        avatarUrl: getAvatarUrl(avatarValue),
        phoneNumber: user.phoneNumber,
        role: user.role,
        dateOfBirth: user.dateOfBirth,
        gender: user.gender,
        languages: user.languages,
        createdAt: user.createdAt,
        hasPassword: true, // Regular login users have passwords
      });

      queueLoginSuccessToast();
      navigate(returnTo, { replace: true });
    } catch (error: any) {
      console.error(error);
      setError(error?.message || "Failed to login");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="login-form flex justify-between items-stretch gap-[20px] mt-[20px] mb-[80px] [@media(max-width:959px)]:mt-[16px] [@media(max-width:959px)]:mb-[60px] rounded-lg [@media(max-width:959px)]:flex-1 [@media(max-width:959px)]:items-center">
      <div className="flex-1 rounded-lg border border-gray-200 shadow-[0_2px_8px_rgba(0,0,0,0.08)] flex items-center justify-center [@media(max-width:959px)]:min-h-[400px]">
        <div className="rounded-lg w-full max-w-[500px] px-[24px] py-[32px] [@media(min-width:960px)]:px-[clamp(1.5rem,4vw,3rem)] [@media(min-width:960px)]:py-[clamp(1.5rem,4vw,3rem)]">
          <h2 className="text-[clamp(28px,5vw,30px)] font-bold text-logo-heading">
            {t("welcomeBack")}
          </h2>
          <p className="text-[16px] font-light text-light-text mt-[8px]">
            {t("transformMentalHealthJourney")}
          </p>

          <form className="mt-[28px]" onSubmit={handleLogin} noValidate={false}>
            <div className="inputs flex flex-col gap-[15px]">
              <FloatingLabelInput
                type="email"
                label={t("emailOrPhone")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              <FloatingLabelInput
                type="password"
                label={t("password")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button
              type="button"
              onClick={() => setShowForgotPassword(true)}
              className="text-[clamp(13px,2vw,15px)] font-semibold text-light-text text-right mt-[10px] block ml-auto hover:text-[#44666C] transition-colors cursor-pointer"
            >
              {t("forgotPassword")}
            </button>

            <ErrorMessage message={error} />

            <PrimaryButton isLoading={isSubmitting} loadingText="Loading">
              {t("login")}
            </PrimaryButton>

            <GoogleButton
              onClick={() => {
                rememberRedirectForOAuth(returnTo);
                window.location.href = `${BACKEND_URL}/oauth/google`;
              }}
            />

            <FormFooterLink
              questionKey="dontHaveAccount"
              linkTextKey="signUpItsFree"
              linkTo="/signup"
            />
          </form>
        </div>
      </div>

      <AuthImage altTextKey="login" objectPosition="0% 50%" />

      {/* Forgot Password Modal */}
      <ForgotPasswordModal
        isOpen={showForgotPassword}
        onClose={() => setShowForgotPassword(false)}
      />
    </div>
  );
}
