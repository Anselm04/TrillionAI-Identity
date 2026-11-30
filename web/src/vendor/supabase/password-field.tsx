import { useId, useState, type ComponentPropsWithoutRef } from "react";

type Props = Omit<ComponentPropsWithoutRef<"input">, "type"> & { label: string };

export function PasswordField({ label, id, ...props }: Props) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);
  return <div>
    <label htmlFor={inputId}>{label}</label>
    <input {...props} id={inputId} type={visible ? "text" : "password"} spellCheck={false}/>
    <button type="button" className="secondary" aria-controls={inputId}
      aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
      onClick={() => setVisible(value => !value)}>
      {visible ? "Hide" : "Show"}
    </button>
  </div>;
}
