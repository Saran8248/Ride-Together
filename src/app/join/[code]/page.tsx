"use client";

import React from "react";
import { useParams } from "next/navigation";
import { JoinTripView } from "@/components/trips/JoinTripView";

export default function JoinByCodePage() {
  const params = useParams<{ code: string }>();
  return <JoinTripView initialCode={params?.code || ""} />;
}
