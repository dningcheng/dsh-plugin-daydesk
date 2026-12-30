import React from "react";

export function WorkspaceHints() {
  return (
    <div className="wdHints" aria-hidden="true">
      <svg
        viewBox="0 0 220 320"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g transform="translate(78 22) rotate(-8 57 49)">
          <rect y="9" width="114" height="94" rx="15" fill="var(--card)" />
          <path d="M1 36h112M28 1v17m58-17v17" />
          <path
            d="M21 54h3m20 0h3m20 0h3m20 0h3M21 76h3m20 0h3m43 0h3"
            strokeWidth="6"
            opacity=".62"
          />
          <circle cx="69" cy="76" r="11" fill="currentColor" stroke="none" />
          <path d="m64 76 4 4 6-8" stroke="var(--card)" />
        </g>
        <g transform="translate(18 204) rotate(6 64 40)">
          <rect width="130" height="82" rx="14" fill="var(--card)" />
          <path d="m17 24 5 5 10-12m-15 25 5 5 10-12M45 23h64M45 41h43" />
          <path d="M45 60h54" opacity=".65" />
          <circle cx="24" cy="60" r="6" />
        </g>
      </svg>
      <svg
        viewBox="0 0 220 320"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g transform="translate(53 39) rotate(7 70 48)">
          <rect width="142" height="99" rx="14" fill="var(--card)" />
          <path d="M1 25h140M16 13h1m10 0h1m10 0h1" />
          <path d="M39 40c-15 0-3 21-18 21 15 0 3 21 18 21m64-42c15 0 3 21 18 21-15 0-3 21-18 21" />
          <path d="M53 50h22M61 61h28M53 72h15" strokeWidth="4" opacity=".66" />
        </g>
        <g transform="translate(24 207) rotate(-9 54 40)">
          <path d="m6 40 96-34-35 84-18-33Z" fill="var(--card)" />
          <path d="M49 57 102 6M31 62 19 74m24-2L24 91" />
        </g>
      </svg>
    </div>
  );
}

// One shared desk, with both teammates looking toward the same screen.
export default function Office() {
  return (
    <svg
      className="wdOffice"
      viewBox="0 0 480 216"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path
        fill="var(--illustration-mist)"
        stroke="none"
        d="M58 199C25 145 60 89 130 91c61 2 68-78 157-78 74 0 68 69 113 91 46 23 52 66 24 95Z"
      />
      {/* Shared code review */}
      <g transform="translate(194 18)">
        <path
          fill="var(--card)"
          d="M14 0h57q14 0 14 14v21q0 14-14 14H43L26 62V49H14Q0 49 0 35V14Q0 0 14 0Z"
        />
        <path
          stroke="var(--illustration-blue)"
          strokeWidth="4"
          d="m30 16-10 9 10 8m25-17 10 9-10 8M46 13l-7 23"
        />
      </g>
      {/* Left teammate, turned toward the laptop */}
      <path
        fill="var(--illustration-hair, currentColor)"
        d="M101 108c-16-33 3-63 33-63 26 0 42 15 41 33l-14 56-59 6c-13-6-10-21-1-32Z"
      />
      <path
        fill="var(--illustration-skin, var(--card))"
        d="M130 111v-15q-13-9-7-16 4-4 10 1 18-2 26-19 10 8 12 23l6 9-6 3q-2 16-17 15l-1 15-15 14-19-20Z"
      />
      <path d="M159 84v2m-4 14q4 4 9 1m-10 11-10-4" />
      <path
        fill="var(--illustration-blue)"
        d="M67 199q4-70 53-81l19 18 15-14q21 5 34 35l26 42Z"
      />
      <path d="m122 120 4 25 13-9 12 9 4-21m-52 42 8 20 48 3" />
      <path
        fill="var(--illustration-skin, var(--card))"
        d="M150 199q3-13 13-15l27-3 13 18Z"
      />
      {/* Right teammate pointing at the screen */}
      <path
        fill="var(--illustration-skin, var(--card))"
        d="m325 122-1-12q-14-1-16-14l-6-3 6-11 4-20 46 1-1 32-7 8 2 21-13 12Z"
      />
      <path
        fill="var(--illustration-hair, currentColor)"
        d="M307 71q-11-5-8-17 2-7 11-8 5-14 21-10 13-9 24 3 17 0 18 17 11 11 0 26l-13 23-10-2 1-12q10-7 5-13-4-5-10 2l-8-15q-15 10-31 6Z"
      />
      <path d="M318 82v2m-3 15q6 2 10-3m-1 14 9-4" />
      <path
        fill="var(--illustration-teal)"
        d="M277 199q9-62 47-80 16 17 29-4 49 3 60 84Z"
      />
      <path d="M322 121q15 25 36-5m13 41-7 25-34 4" />
      <path
        fill="var(--illustration-skin, var(--card))"
        d="m310 177-24-21-12-18q-4-6 2-8 3-1 11 9l-16-22q-4-7 3-8 4 0 23 23 12 2 14 20l12 9Z"
      />
      <path fill="var(--illustration-teal)" d="M330 199l-29-23 18-21 32 21" />
      {/* Laptop and desk */}
      <path
        fill="var(--card)"
        d="m181 191-12-65q-1-8 7-8h118q8 0 7 8l-12 65Z"
      />
      <path
        fill="var(--illustration-screen, var(--illustration-mist))"
        stroke="none"
        d="m186 186-11-62h120l-11 62Z"
      />
      <circle
        cx="235"
        cy="155"
        r="14"
        fill="var(--illustration-blue)"
        stroke="none"
      />
      <path stroke="white" strokeWidth="3.5" d="m228 155 5 5 9-10" />
      <path fill="var(--card)" d="M155 191h160q-2 8-11 8H166q-9 0-11-8Z" />
      <path d="M37 199h406" />
    </svg>
  );
}
