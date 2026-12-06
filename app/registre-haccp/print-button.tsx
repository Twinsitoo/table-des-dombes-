"use client";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="rounded-md bg-black px-3 py-1.5 font-medium text-white hover:bg-neutral-800">
      Imprimer / PDF
    </button>
  );
}
