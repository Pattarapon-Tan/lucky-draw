"use client";

import { AnimatePresence, motion } from "motion/react";

/** ข้อความที่หมุนเปลี่ยนแบบสล็อตแมชชีน */
export default function SlotText({
  value,
  spinKey,
  locked,
  className = "",
}: {
  value: string;
  spinKey: number;
  locked: boolean;
  className?: string;
}) {
  return (
    <motion.div
      className={`relative w-full overflow-hidden [mask-image:linear-gradient(to_bottom,transparent,black_22%,black_78%,transparent)] ${className}`}
      animate={locked ? { scale: [1, 1.18, 1] } : { scale: 1 }}
      transition={{ duration: 0.5, ease: "easeOut" }}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={spinKey}
          initial={{ y: "-90%", opacity: 0, filter: "blur(6px)" }}
          animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
          exit={{ y: "90%", opacity: 0, filter: "blur(6px)" }}
          transition={{ duration: locked ? 0.35 : 0.06 }}
          className={locked ? "text-gold drop-shadow-[0_0_25px_rgba(252,217,106,0.6)]" : "truncate text-white/90"}
        >
          {!value
            ? "\u00a0"
            : locked
              ? value.split(" ").map((w, i) => (
                  <span key={i} className="inline-block whitespace-nowrap px-[0.12em]">
                    {w}
                  </span>
                ))
              : value}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}
