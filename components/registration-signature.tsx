'use client';

import React, { useRef, type PointerEvent, type SVGProps } from 'react';
import { MAX_SIGNATURE_POINTS, SIGNATURE_HEIGHT, SIGNATURE_WIDTH } from '@/lib/registration';
import type { RegistrationSignature, SignaturePoint } from '@/types/onboarding';

export function SignatureDrawing({ strokes, ...props }: SVGProps<SVGSVGElement> & { strokes: RegistrationSignature }) {
 return <svg className="registration-signature" viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`} {...props}>
  {strokes.map((stroke, index) => stroke.length === 1
   ? <circle key={index} cx={stroke[0][0]} cy={stroke[0][1]} r="2" fill="currentColor"/>
   : <polyline key={index} points={stroke.map(point => point.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round"/>)}
 </svg>;
}

function signaturePoint(event: PointerEvent<SVGSVGElement>): SignaturePoint {
 const bounds = event.currentTarget.getBoundingClientRect();
 return [
  Math.round(Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) * SIGNATURE_WIDTH),
  Math.round(Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)) * SIGNATURE_HEIGHT),
 ];
}

export function RegistrationSignatureField({ value, onChange }: { value: RegistrationSignature; onChange: (signature: RegistrationSignature) => void }) {
 const activePointer = useRef<number | null>(null);
 const strokes = useRef(value);
 const pointCount = useRef(0);

 function addPoint(event: PointerEvent<SVGSVGElement>, start = false) {
  if (pointCount.current >= MAX_SIGNATURE_POINTS) return;
  const point = signaturePoint(event);
  if (start) {
   strokes.current = [...strokes.current, [point]];
  } else {
   const lastStroke = strokes.current.at(-1)!;
   const [x, y] = lastStroke.at(-1)!;
   if (Math.abs(x - point[0]) + Math.abs(y - point[1]) < 2) return;
   strokes.current = [...strokes.current.slice(0, -1), [...lastStroke, point]];
  }
  pointCount.current++;
  onChange(strokes.current);
 }

 return <fieldset className="signup-question">
  <legend>Signature *</legend>
  <p id="signature-help" className="hint">Sign with your finger on a touchscreen, or draw your signature with a mouse.</p>
  <SignatureDrawing strokes={value} role="img" aria-label="Signature pad" aria-describedby="signature-help"
   onPointerDown={event => {
    if (activePointer.current !== null || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointer.current = event.pointerId;
    addPoint(event, true);
   }}
   onPointerMove={event => { if (activePointer.current === event.pointerId) addPoint(event); }}
   onPointerUp={event => { if (activePointer.current === event.pointerId) addPoint(event); }}
   onLostPointerCapture={event => { if (activePointer.current === event.pointerId) activePointer.current = null; }}
  />
  <button type="button" className="secondary" disabled={!value.length} onClick={() => {
   activePointer.current = null;
   strokes.current = [];
   pointCount.current = 0;
   onChange([]);
  }}>Clear signature</button>
 </fieldset>;
}
