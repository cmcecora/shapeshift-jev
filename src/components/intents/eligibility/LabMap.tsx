"use client";

import { motion, useReducedMotion } from "motion/react";
import { easeOut, spring, tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * The vector map in the labs tile: your location (pulsing ring), a dotted route, and a pin that drops onto the lab.
 * Sample data; nothing here is a real place. Delays are from the screen mounting, like the other screens' effects.
 */
export function LabMap() {
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 260 150" role="img" aria-label="Map: a lab 0.4 miles from you" className="block w-full">
      <rect width="260" height="150" fill="#eef0ea" />
      <rect x="168" y="10" width="80" height="46" rx="10" fill="#d9e8d0" />
      <path d="M-10 118 C 50 96, 96 146, 168 124 S 262 104, 272 98" stroke="#cfe1f2" strokeWidth="18" fill="none" />
      <g stroke="#fff" strokeLinecap="round">
        <path d="M0 44 H260" strokeWidth="8" />
        <path d="M0 84 H260" strokeWidth="8" />
        <path d="M64 0 V150" strokeWidth="8" />
        <path d="M140 0 V150" strokeWidth="8" />
        <path d="M0 22 H260" strokeWidth="3.5" />
        <path d="M0 64 H260" strokeWidth="3.5" />
        <path d="M102 0 V150" strokeWidth="3.5" />
        <path d="M206 0 V150" strokeWidth="3.5" />
      </g>
      <motion.path
        d="M64 122 V84 H140 V50"
        stroke="#4a2d9c"
        strokeWidth="3"
        strokeDasharray="1 6"
        strokeLinecap="round"
        fill="none"
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.8, ease: easeOut, delay: 0.6 }}
      />
      {/* ping loops in CSS; reduced motion leaves the ring still */}
      <circle
        cx="64"
        cy="122"
        r="9"
        fill="#3b5bdb"
        opacity=".25"
        className={cn("origin-center [transform-box:fill-box]", !reduce && "animate-ping")}
        style={{ animationDuration: "1.8s" }}
      />
      <circle cx="64" cy="122" r="5.5" fill="#3b5bdb" stroke="#fff" strokeWidth="2.5" />
      <motion.ellipse
        cx="140"
        cy="49"
        rx="7"
        ry="2.5"
        fill="#000"
        opacity=".18"
        style={{ transformBox: "fill-box", transformOrigin: "center" }}
        initial={reduce ? false : { scale: 0.3, opacity: 0 }}
        animate={{ scale: 1, opacity: 0.18 }}
        transition={{ scale: { ...spring.bouncyHalf, delay: 0.9 }, opacity: { ...tween.fade, delay: 0.9 } }}
      />
      <motion.g
        initial={reduce ? false : { y: -26, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ y: { ...spring.bouncyHalf, delay: 0.9 }, opacity: { ...tween.fade, delay: 0.9 } }}
      >
        <path d="M140 48 C 131 38 127 32 127 26 A13 13 0 1 1 153 26 C 153 32 149 38 140 48 Z" fill="#4a2d9c" />
        <circle cx="140" cy="26" r="4.8" fill="#fff" />
      </motion.g>
    </svg>
  );
}
