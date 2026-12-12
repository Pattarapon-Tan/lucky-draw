"use client";

import { useState } from "react";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (res.ok) window.location.href = "/";
    else setError("รหัสผ่านไม่ถูกต้อง");
  };
  return (
    <div className="relative z-10 flex flex-1 items-center justify-center p-4">
      <form onSubmit={submit} className="glass flex w-full max-w-sm flex-col gap-4 rounded-2xl p-8 text-center">
        <div className="text-5xl">🎁</div>
        <h1 className="text-2xl font-bold text-gold">Lucky Draw</h1>
        <input
          type="password"
          className="input"
          placeholder="รหัสผ่าน"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
        />
        {error && <p className="text-sm text-rose-300">{error}</p>}
        <button className="btn-gold">เข้าสู่ระบบ</button>
      </form>
    </div>
  );
}
