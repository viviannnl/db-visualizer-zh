"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { FIRST_LESSON_ID } from "@/lib/lessons";

/** 首页直接进第一课；没有脚本时留一个链接，不至于看到空白。 */
export default function Home() {
  const router = useRouter();

  useEffect(() => {
    router.replace(`/lesson/${FIRST_LESSON_ID}`);
  }, [router]);

  return (
    <main className="boot-gate">
      <p>正在接通 DB-18 …</p>
      <Link href={`/lesson/${FIRST_LESSON_ID}`}>从这里开始：B+ 树查找</Link>
    </main>
  );
}