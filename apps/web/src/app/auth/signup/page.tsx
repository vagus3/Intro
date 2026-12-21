import type { Metadata } from "next";
import { SignupForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "회원가입", alternates: { canonical: "/auth/signup" } };
export default function SignupPage() { return <SignupForm />; }
