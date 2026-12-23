"use client";

import type { FormEvent, ReactNode } from "react";
import { leaveDevice } from "@/lib/device-person-web";

/** From a form of its own: the menu that held the button may have closed by now, and a removed form does not submit. */
function postLogout(): void {
  const form = document.createElement("form");
  form.action = "/logout";
  form.method = "POST";
  document.body.append(form);
  form.submit();
}

/** The way out for a button that is not in the form: the same steps. */
export function signOutHere(): void {
  void leaveDevice().finally(postLogout);
}

/**
 * The one way out of the web app: clears what this browser keeps of the
 * person, then posts to /logout, which ends the session. Wrap a submit button.
 */
export function SignOutForm({ children }: { children: ReactNode }) {
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    signOutHere();
  };
  return (
    <form action="/logout" method="POST" onSubmit={onSubmit}>
      {children}
    </form>
  );
}
