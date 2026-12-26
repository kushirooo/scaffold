import type { Metadata } from "next";
import { ForgotPasswordPage } from "@/components/us19-password-recovery";

export const metadata: Metadata = { title: "Forgot Password" };

export default function Page() {
  return <ForgotPasswordPage />;
}
