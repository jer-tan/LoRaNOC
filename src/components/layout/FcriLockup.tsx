import Image from "next/image";

const FCRI_LOGO_URL = "https://www.sunwayuniversity.edu.my/sites/default/files/styles/max_width_400px/public/mediaimage/2026/cropped-fcri-logo-website.png.webp?itok=cxqdHiCE";

export function FcriLockup({ prominent = false }: { prominent?: boolean }) {
  return (
    <span className={`fcri-lockup${prominent ? " prominent" : ""}`}>
      <Image
        className="fcri-logo"
        src={FCRI_LOGO_URL}
        alt="Future Cities Research Institute — Sunway University and Lancaster University"
        width={400}
        height={202}
        sizes={prominent ? "260px" : "122px"}
        priority
      />
    </span>
  );
}
