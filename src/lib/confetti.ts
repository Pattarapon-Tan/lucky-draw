import confetti from "canvas-confetti";

const colors = ["#fcd96a", "#f6c33b", "#ffffff", "#f472b6", "#a78bfa"];

export function burst() {
  void confetti({ particleCount: 80, spread: 70, startVelocity: 35, origin: { y: 0.45 }, colors, zIndex: 40 });
}

/** พลุชุดใหญ่ตอนประกาศผล */
export function celebrate(duration = 3500) {
  const end = Date.now() + duration;
  void confetti({ particleCount: 180, spread: 120, startVelocity: 55, origin: { y: 0.5 }, colors, zIndex: 40 });
  const frame = () => {
    void confetti({ particleCount: 4, angle: 60, spread: 60, origin: { x: 0, y: 0.75 }, colors, zIndex: 40 });
    void confetti({ particleCount: 4, angle: 120, spread: 60, origin: { x: 1, y: 0.75 }, colors, zIndex: 40 });
    if (Date.now() < end) requestAnimationFrame(frame);
  };
  frame();
}
