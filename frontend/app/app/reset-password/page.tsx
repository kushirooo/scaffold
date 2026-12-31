import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordPage } from "@/components/us19-password-recovery";

export const metadata: Metadata = { title: "Reset Password" };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <ResetPasswordPage />
    </Suspense>
  );
}
