import type { Metadata } from "next";
import { JobSites } from "@/components/job-sites";

export const metadata: Metadata = { title: "채용 사이트" };
export default function JobSitesPage() { return <JobSites/>; }
