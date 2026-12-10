'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import WindowPrint from "@/components/WindowPrint";
import { IconEye, IconEyeOff } from '@/components/Icons';

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [err, setErr] = useState('');
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setErr('Both credentials are required.');
      return;
    }
    setPending(true);
    setErr('');
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErr(data.error || 'Invalid credentials.');
        setPending(false);
        return;
      }
      router.push('/');
      router.refresh();
    } catch {
      setErr('Connection error. Please try again.');
      setPending(false);
    }
  }

  return (
    <main className="cover-login">
      <div className="cover-binding">
        <div className="cover-front">
          <WindowPrint />
          <h1>Traveler&rsquo;s Log</h1>
          <p className="cover-inscription">For the things I might otherwise forget.</p>
        </div>
        <form className="cover-form" onSubmit={onSubmit}>
          <h2>Open my journal</h2>
          <div className="tl-input-group">
            <label className="sr-only" htmlFor="login-username">Username</label>
            <input
              id="login-username"
              className="tl-lock-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username"
              autoComplete="username"
            />
          </div>
          <div className="tl-input-group tl-password-group">
            <label className="sr-only" htmlFor="login-password">Password</label>
            <input
              id="login-password"
              className="tl-lock-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type={showPassword ? 'text' : 'password'}
              placeholder="Password"
              autoComplete="current-password"
            />
            {password && (
              <button
                type="button"
                className="tl-password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <IconEyeOff size={15} /> : <IconEye size={15} />}
              </button>
            )}
          </div>
          <button className="tl-lock-btn" type="submit" disabled={pending}>
            {pending ? 'Opening…' : 'Unlock journal →'}
          </button>
          <div className="tl-lock-err" role="alert" aria-live="polite">{err}</div>
        </form>
      </div>
    </main>
  );
}
