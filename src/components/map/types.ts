import { RiderViewModel } from "@/lib/types";

export interface GroupMapProps {
  riders: RiderViewModel[];
  selectedUid: string | null;
  onSelectRider: (uid: string) => void;
  focusTrigger: number;
}
