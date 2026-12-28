import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import QuoteTreeHome from "./QuoteTreeHome";

// Force dynamic rendering - don't cache this page
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function Home({
  searchParams: query,
}: {
  searchParams: Promise<{
    code?: string;
    type?: string;
    next?: string;
    error?: string;
    error_code?: string;
    error_description?: string;
  }>;
}) {
  const searchParams = await query;
  // Handle password reset codes that come to root URL
  if (searchParams.code) {
    console.log("=== CODE EXCHANGE ATTEMPT ===");
    console.log("Code:", searchParams.code);
    console.log("Next:", searchParams.next);
    console.log("Type:", searchParams.type);

    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(
      searchParams.code,
    );

    console.log("Exchange result:", {
      hasSession: !!data?.session,
      hasUser: !!data?.user,
      error: error?.message,
    });

    if (!error && data.session) {
      console.log("✅ Code exchange successful, redirecting to reset-password");
      redirect("/auth/reset-password");
    }

    console.error("❌ Code exchange failed:", error);
    console.error("Error details:", {
      message: error?.message,
      status: error?.status,
      name: error?.name,
    });
  }

  if (searchParams.error) {
    console.error("Supabase redirect error:", {
      error: searchParams.error,
      error_code: searchParams.error_code,
      error_description: searchParams.error_description,
    });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // If user is logged in, redirect to dashboard
  if (user) {
    redirect("/dashboard");
  }

  return <QuoteTreeHome />;
}
