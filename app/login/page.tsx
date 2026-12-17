"use client";

import { useActionState } from "react";
import { signIn } from "../actions";

export default function LoginPage() {
  const [error, action, pending] = useActionState(signIn, null);
  return (
    <div id="login">
      <section className="hero">
        <div className="appname">DTMI Service Agreements</div>
        <div>
          <h1>Build a service agreement in minutes.</h1>
          <ul className="feat">
            <li><b>Pick the equipment</b>Asset types, quantities and the covered equipment list.</li>
            <li><b>Checklists fill in</b>Tasks, months and hours come from the service team&apos;s checklists.</li>
            <li><b>Price it with margin</b>Labor and materials at cost, your margin on top.</li>
          </ul>
        </div>
        <i className="stripe" />
        <i className="stripe b" />
      </section>
      <section className="form">
        <form action={action}>
          <img src="/logo.png" alt="Daikin TMI" style={{ width: 220, height: "auto" }} />
          <h2>Sign in</h2>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="current-password" required />
          </label>
          {error && <p className="err" role="alert">{error}</p>}
          <button className="btn" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
          <p className="hint">No account yet? Ask an admin to add you.</p>
        </form>
      </section>
    </div>
  );
}
