# Interface refresh — 2026-11-09

Shared authentication and workspace components now use a consistent forest/teal
palette, quieter backgrounds, clearer typography, rounded cards and restrained shadows.
Primary buttons use a 52px minimum height; compact filter controls retain 44px
minimum touch targets. Secondary controls have lighter visual weight. Selection,
keyboard focus, pointer hover, disabled and loading states remain distinct. Long
labels wrap instead of truncating. Inputs preserve caller focus/blur handlers;
multiline fields have room for longer content. Navigation links show an arrow.

Button presses animate over 110ms, new content enters over 220ms, and native stack
screen changes fade over 180ms. Device reduced motion disables these effects;
content starts visible while the preference is loading, with no mandatory delay.
Native animations use the native driver; web uses the supported JS driver.

Authentication stacks on small screens and shows the dark editorial panel at 950px.
Forms have bounded width. Workspace content is bounded to 1100px. Tab controls have
larger spacing and selected backgrounds. Existing routes, roles and data flows
remain unchanged. No package or private configuration is added to Git.

Browser review covered phone-width sign-in and registration navigation. Signed-in
admin flows and physical Android visual acceptance remain owner checks. Automated
check results and delivery reference are recorded in DEVELOPMENT_HANDOFF.md.
