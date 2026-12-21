import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "로그인", alternates: { canonical: "/auth/login" } };
export default function LoginPage() { return <LoginForm />; }
