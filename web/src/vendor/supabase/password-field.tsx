import { useEffect, useId, useState, type ComponentPropsWithoutRef } from "react";

import { estimatePasswordStrength } from "./password-strength";

type Props = Omit<ComponentPropsWithoutRef<"input">, "type"> & { label: string; showStrength?: boolean };

export function PasswordField({ label, id, showStrength = false, ...props }: Props) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
  // A host can clear a controlled field after a completed or cancelled flow.
  // Do not carry a reveal choice from that credential into the next entry.
  useEffect(() => {
    if (props.value === "") setVisible(false);
  }, [props.value]);
  const password = showStrength && typeof props.value === "string" ? props.value : "";
  const [strength, setStrength] = useState<Awaited<ReturnType<typeof estimatePasswordStrength>>>(null);
  useEffect(() => {
    let current = true;
    setStrength(null);
    if (password) {
      const delay = setTimeout(() => {
        void estimatePasswordStrength(password).then(
          result => { if (current) setStrength(result); },
          () => { if (current) setStrength(null); },
        );
      }, 180);
      return () => { current = false; clearTimeout(delay); };
    }
  }, [password]);

  return <div>
    <label htmlFor={inputId}>{label}</label>
    <input {...props} id={inputId} type={visible ? "text" : "password"} spellCheck={false}
      onChange={event => {
        if (event.currentTarget.value === "") setVisible(false);
        props.onChange?.(event);
      }}/>
    <button type="button" className="secondary" aria-controls={inputId}
      aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
      onClick={() => setVisible(value => !value)}>
      {visible ? "Hide" : "Show"}
    </button>
    {password && strength && <div>
      <meter min={0} max={4} value={strength.score} aria-label="Estimated password strength"
        aria-valuetext={strength.label} />
      <span> {strength.label}</span>
    </div>}
  </div>;
}
