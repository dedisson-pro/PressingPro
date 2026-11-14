"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useUser } from "@/lib/api";
import { homeFor } from "@/lib/format";

export default function Home() {
  const user = useUser();
  const router = useRouter();
  useEffect(() => {
    if (user === undefined) return;
    router.replace(user ? homeFor(user.role) : "/login");
  }, [user, router]);
  return null;
}
