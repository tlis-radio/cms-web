import React from 'react';
import * as parts from './parts';
import type {P, Tone} from './parts';

// Everything below is in the Figma export's coordinate space (798 x 918).
const COLORS: Record<Tone, string> = {dark: '#591600', light: '#FFFFFF', wing: '#CBA164'};
const OUTLINE = '#FFFFFF';
const OUTLINE_W = 10; // centred stroke under the fill = 5 visible outside, same as in Figma

// Rig pivots
export const GROUND_Y = 912;
const HIPS = {x: 385, y: 680};
const HIP_L = {x: 338, y: 655};
const HIP_R = {x: 420, y: 655};
const LEG_LENGTH = GROUND_Y - HIP_L.y;
const SHOULDER_L = {x: 318, y: 415};
const SHOULDER_R = {x: 465, y: 415};
const WING_L = {x: 335, y: 370};
const WING_R = {x: 450, y: 380};
const NECK = {x: 389, y: 375};
// antennae pivot inside the head, where they grow from, not at its edge
const ANTENNA_L = {x: 336, y: 178};
const ANTENNA_R = {x: 462, y: 174};

// Face features (indices into parts.head: outline, face, mouth, mouth inside, eye L, eye R, brow L, brow R)
const MOUTH_TOP = {x: 397, y: 277};
const EYE_L = {x: 351.8, y: 208.4};
const EYE_R = {x: 465.9, y: 219.2};

export type Pose = {
	bodyX: number; // upper body offset; the legs stretch between it and the feet
	bodyY: number; // + is down
	tilt: number; // upper body lean (deg) around the hips
	squash: number; // upper body squash/stretch (<1 squash, >1 stretch)
	headX: number;
	headY: number;
	headTilt: number;
	footLX: number; // where each foot stands, sideways from its home
	footRX: number;
	footLY: number; // foot height above the ground
	footRY: number;
	armL: number; // + raises the left arm (clockwise)
	armR: number; // - raises the right arm (counter-clockwise)
	wingL: number; // + opens the left wing outwards
	wingR: number; // - opens the right wing outwards
	antennaL: number;
	antennaR: number;
	mouth: number; // 0 closed .. 1 original open smile
	mouthW: number; // horizontal mouth scale
	blink: number; // 0 open .. 1 closed
	brow: number; // vertical brow offset (negative = raised)
};

export const REST: Pose = {
	bodyX: 0, bodyY: 0, tilt: 0, squash: 1, headX: 0, headY: 0, headTilt: 0,
	footLX: 0, footRX: 0, footLY: 0, footRY: 0, armL: 0, armR: 0,
	wingL: 0, wingR: 0, antennaL: 0, antennaR: 0,
	mouth: 1, mouthW: 1, blink: 0, brow: 0,
};

const Paths: React.FC<{ps: P[]}> = ({ps}) => (
	<>
		{ps.map((p, i) => (
			<path key={i} d={p.d} fill={COLORS[p.fill]} />
		))}
	</>
);

/** A part with the white keyline behind it, so it reads against whatever dark part is underneath. */
const Part: React.FC<{ps: P[]; children?: React.ReactNode}> = ({ps, children}) => (
	<>
		{ps.map((p, i) =>
			p.fill === 'light' ? null : (
				<path key={i} d={p.d} fill="none" stroke={OUTLINE} strokeWidth={OUTLINE_W} strokeLinejoin="round" />
			),
		)}
		<Paths ps={ps} />
		{children}
	</>
);

const scaleAround = (cx: number, cy: number, sx: number, sy: number) =>
	`translate(${cx} ${cy}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`;

const rot = (deg: number, p: {x: number; y: number}) => `rotate(${deg} ${p.x} ${p.y})`;

// the top of the leg stays on the hip (which moves with the body), the foot stays where it stands
const legTransform = (hip: {x: number; y: number}, pose: Pose, footX: number, lift: number) => {
	const k = Math.max(0.3, (LEG_LENGTH - pose.bodyY - lift) / LEG_LENGTH);
	const lean = (footX - pose.bodyX) / LEG_LENGTH;
	return `matrix(1 0 ${lean} ${k} ${pose.bodyX - lean * hip.y} ${hip.y + pose.bodyY - k * hip.y})`;
};

export const Character: React.FC<{pose: Pose}> = ({pose}) => {
	const sq = pose.squash;
	const upper = `translate(${pose.bodyX} ${pose.bodyY}) ${rot(pose.tilt, HIPS)} ${scaleAround(HIPS.x, HIPS.y, 1 + (1 - sq) * 0.9, sq)}`;
	const [headOutline, face, mouth, mouthInside, eyeL, eyeR, browL, browR] = parts.head;
	const eyeOpen = 1 - 0.92 * Math.min(1, Math.max(0, pose.blink));
	return (
		<g>
			{/* Wings sit behind everything but move with the upper body */}
			<g transform={upper}>
				<g transform={rot(pose.wingL, WING_L)}>
					<Part ps={parts.wingL} />
				</g>
				<g transform={rot(pose.wingR, WING_R)}>
					<Part ps={parts.wingR} />
				</g>
			</g>
			{/* Legs */}
			<g transform={legTransform(HIP_R, pose, pose.footRX, pose.footRY)}>
				<Part ps={parts.legR} />
			</g>
			<g transform={legTransform(HIP_L, pose, pose.footLX, pose.footLY)}>
				<Part ps={parts.legL} />
			</g>
			{/* Upper body: arms, body, head */}
			<g transform={upper}>
				<g transform={rot(pose.armR, SHOULDER_R)}>
					<Part ps={parts.armR} />
				</g>
				<g transform={rot(pose.armL, SHOULDER_L)}>
					<Part ps={parts.armL} />
				</g>
				<Part ps={parts.body} />
				<g transform={`translate(${pose.headX} ${pose.headY}) ${rot(pose.headTilt, NECK)}`}>
					<g transform={rot(pose.antennaR, ANTENNA_R)}>
						<Part ps={parts.antennaR} />
					</g>
					<g transform={rot(pose.antennaL, ANTENNA_L)}>
						<Part ps={parts.antennaL} />
					</g>
					<Part ps={[headOutline, face]} />
					{/* Mouth scales from its top edge, so it closes upwards into the smile line */}
					<g transform={scaleAround(MOUTH_TOP.x, MOUTH_TOP.y, Math.min(1, pose.mouthW), Math.min(1, Math.max(0.08, pose.mouth)))}>
						<Paths ps={[mouth, mouthInside]} />
					</g>
					<g transform={scaleAround(EYE_L.x, EYE_L.y, 1, eyeOpen)}>
						<Paths ps={[eyeL]} />
					</g>
					<g transform={scaleAround(EYE_R.x, EYE_R.y, 1, eyeOpen)}>
						<Paths ps={[eyeR]} />
					</g>
					<g transform={`translate(0 ${pose.brow})`}>
						<Paths ps={[browL, browR]} />
					</g>
				</g>
			</g>
		</g>
	);
};
