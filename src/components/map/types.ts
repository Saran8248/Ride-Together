import { RiderViewModel, TripRoute } from "@/lib/types";

export interface GroupMapProps {
  riders: RiderViewModel[];
  route?: TripRoute | null;
  theme?: "dark" | "light";
  selectedUid: string | null;
  onSelectRider: (uid: string) => void;
  focusTrigger: number;
  /** "follow" tracks current user at street-level zoom as vehicle moves; "overview" fits full route + group. */
  cameraMode?: "follow" | "overview";
  onUserPan?: () => void;
}
