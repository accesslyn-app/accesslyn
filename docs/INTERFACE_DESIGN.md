# Accesslyn interface design

The application uses a blue-to-violet gradient, rounded white cards, pale
backgrounds, and a shared hierarchy across authentication, community and
administrator screens. The supplied responsive template informs the gradient
panels and curved background shapes. Content remains specific to facility
discovery, reporting and review.

Shared workspace headers use white text on the gradient. Account forms use
a bounded white card, with a wider story panel on desktop. Community and
administrator tabs use consistent outline icons, selected backgrounds and
labels. Links have chevrons and pointer/press feedback.

Primary buttons have a 52px minimum height. Compact filter controls have
44px minimum touch targets. Inputs show focus, loading and validation
feedback. Selection and important statuses include text. Content wraps
for narrow screens and is bounded on desktop.

Button presses animate over 110ms, content enters over 220ms and stack
navigation fades over 180ms. Device reduced-motion preferences disable
these effects. The shared gradient uses the SDK-compatible
expo-linear-gradient component on web and native platforms.

Physical Android and signed-in visual acceptance remain part of the owner
walkthrough. The README describes completed implementation and tracks
deployment and final acceptance as delivery milestones.
