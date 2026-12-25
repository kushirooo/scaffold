import type { Metadata } from "next";
import "../us19.css";
import { ForgotPasswordPage } from "@/components/us19-password-recovery";

export const metadata: Metadata = { title: "Forgot Password" };

export default function Page() {
  return <ForgotPasswordPage />;
}
