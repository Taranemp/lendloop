"use client";

import Link from "next/link";
import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { isClerkConfigured } from "@/lib/demo-data";

// Header sign-in controls. In demo mode (no Clerk key) this renders a
// plain link so the layout still looks complete in screenshots.
export default function AuthControls() {
  if (!isClerkConfigured) {
    return (
      <Link className="btn" href="/sign-in">
        Sign in to lend or borrow
      </Link>
    );
  }
  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button className="btn">Sign in to lend or borrow</button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <span className="row">
          <Link href="/dashboard">Dashboard</Link>
          <UserButton />
        </span>
      </Show>
    </>
  );
}
