import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LessonConsole } from "@/components/Console";
import { buildNav, locateLesson } from "@/lib/lessons";

export const dynamicParams = false;

export function generateStaticParams(): Array<{ id: string }> {
  return buildNav().flatMap((m) => m.lessons.map((l) => ({ id: l.id })));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const place = locateLesson(decodeURIComponent(id));
  if (place === null) return { title: "没有这一课 · DB-18" };
  return {
    title: `${place.lessonNo}. ${place.course.title} · DB-18`,
    description: place.course.question,
  };
}

export default async function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const place = locateLesson(decodeURIComponent(id));
  if (place === null) notFound();

  return (
    <LessonConsole
      course={place.course}
      modules={place.nav}
      lessonNo={place.lessonNo}
      moduleNo={place.moduleNo}
    />
  );
}