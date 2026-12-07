import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { isEsaAdmin } from "@/lib/roles";
import { InstitutionalHeader } from "@/components/InstitutionalHeader";
import { InstitutionalFooter } from "@/components/InstitutionalFooter";
import { BadgeQueue } from "@/components/admin/BadgeQueue";
import { db } from "@esa/db";
import { env } from "@/lib/env";
import { DEFAULT_FOOTER } from "@/lib/settings-defaults";

export default async function AdminBadgesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!isEsaAdmin(user)) redirect("/");

  let footerSettings = DEFAULT_FOOTER;
  try {
    const row = await db.query.platformSettings.findFirst({
      where: (s, { eq }) => eq(s.key, "footer"),
    });
    if (row) footerSettings = { ...DEFAULT_FOOTER, ...JSON.parse(row.value) };
  } catch {}

  const paybillNumber = footerSettings.paybillNumber || env.NEXT_PUBLIC_ESA_PAYBILL_NUMBER;
  const accountNumber = footerSettings.accountNumber || env.NEXT_PUBLIC_ESA_ACCOUNT_NUMBER;
  const paybillName = footerSettings.paybillName || env.NEXT_PUBLIC_ESA_PAYBILL_NAME;
  const badgeFee = footerSettings.badgeFee || env.NEXT_PUBLIC_ESA_BADGE_FEE;

  return (
    <div className="min-h-screen bg-surface flex flex-col font-sans text-ink">
      <InstitutionalHeader user={user} showAdmin={true} />
      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-8">
          <div className="flex items-center gap-2 mb-2 text-xs">
            <Link href="/admin" className="text-neutral-500 hover:text-ink">
              ← Admin Console
            </Link>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            Membership Badge Verification Queue
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-neutral-600">
            Cross-check student M-Pesa transaction reference codes against the official Paybill statement
            for {paybillName} (Paybill: {paybillNumber} · Acc: {accountNumber} · Fee: KES {badgeFee}) before authorizing.
          </p>
        </header>

        <BadgeQueue />
      </main>
      <InstitutionalFooter />
    </div>
  );
}
