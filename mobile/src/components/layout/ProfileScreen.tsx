import { useEffect, useRef, useState } from "react";
import { Image, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ResponsiveGrid } from "./ResponsiveGrid";
import { Action, Notice } from "@/components/auth/AuthUI";
import { useAuth } from "@/contexts/AuthContext";
import { useBackendRequest } from "@/hooks/useBackendRequest";
import { getAccountProfile, maxAvatarBytes, removeAvatar, saveAccountProfile, uploadAvatar, type AccountProfile } from "@/services/accountProfileService";
import { signOut } from "@/services/authService";
import { palette } from "@/constants/accesslyn";
import { AppCard, AppScreen, appScreenStyles as styles } from "./AppScreen";
import { WorkspaceLink } from "./WorkspaceLinks";

export function profileInitials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => Array.from(part)[0]).join("").toLocaleUpperCase() || "A";
}

function ProfileDetails({ account, refresh }: { account: AccountProfile; refresh: () => void }) {
  const { refreshProfile } = useAuth();
  const mounted = useRef(true);
  const [saved, setSaved] = useState(account);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(account.full_name ?? "");
  const [bio, setBio] = useState(account.bio);
  const [busy, setBusy] = useState<"save" | "photo" | "remove" | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [imageFailed, setImageFailed] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const picking = useRef(false);
  const narrow = useWindowDimensions().width < 560;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; operation.current?.abort(); }; }, []);

  async function perform(kind: "save" | "photo" | "remove", work: (signal: AbortSignal) => Promise<AccountProfile>) {
    if (operation.current || !mounted.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(kind);
    setNotice(undefined);
    try {
      const updated = await work(controller.signal);
      if (controller.signal.aborted) return;
      setSaved(updated);
      if (kind === "save") void refreshProfile?.().catch(() => {});
      setName(updated.full_name ?? "");
      setBio(updated.bio);
      setEditing(false);
      setImageFailed(false);
      setConfirmRemove(false);
      setNotice({ text: kind === "save" ? "Profile saved." : kind === "photo" ? "Profile photo updated." : "Profile photo removed." });
    } catch (error) {
      if (!controller.signal.aborted) setNotice({ text: error instanceof Error ? error.message : "Your changes could not be saved. Try again.", error: true });
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setBusy(null);
    }
  }

  async function choosePhoto() {
    if (busy || picking.current || editing) return;
    picking.current = true;
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.85 });
      if (picked.canceled || !mounted.current) return;
      const photo = picked.assets[0];
      if ((photo.fileSize ?? photo.file?.size ?? 0) > maxAvatarBytes) {
        setNotice({ error: true, text: "Choose a profile photo of 2 MB or less." });
        return;
      }
      await perform("photo", (signal) => uploadAvatar(photo, signal));
    } catch {
      setNotice({ error: true, text: "Could not open your photo library. Please try again." });
    } finally {
      picking.current = false;
    }
  }
  const nameValid = !!name.trim() && name.trim().length <= 80 && !/[\r\n\t]/.test(name);
  const joined = new Date(saved.created_at).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  return <>
    <AppCard title="Your profile">
      <View style={[s.identity, narrow && s.stacked]}>
        <View style={s.avatar}>
          {saved.avatar_url && !imageFailed ? <Image source={{ uri: saved.avatar_url }} accessibilityLabel="Your profile photo" style={s.photo} onError={() => setImageFailed(true)} /> :
            <Text accessibilityLabel="Profile initials" style={s.initials}>{profileInitials(saved.full_name ?? "")}</Text>}
        </View>
        <View style={s.identityText}>
          <Text accessibilityRole="header" style={s.name}>{saved.full_name?.trim() || "Your profile"}</Text>
          <Text style={s.role}>{saved.role === "admin" ? "Administrator" : "Community member"}</Text>
          <Text style={styles.body}>Member since {joined}</Text>
        </View>
      </View>
      {!!saved.bio && <Text style={styles.body}>{saved.bio}</Text>}
      {!saved.bio && !editing && <Text style={styles.body}>Add a short bio to introduce yourself.</Text>}
      <View style={s.stat}>
        <Text style={s.statNumber}>{saved.contribution_count ?? "—"}</Text>
        <Text style={s.statLabel}>Reports contributed</Text>
        <Text style={s.help}>Your submitted accessibility observations, across all review statuses.</Text>
      </View>
      {saved.contribution_count === null && <Action secondary label="Retry contribution count" onPress={refresh} />}
      <Text style={s.help}>Your profile details are not displayed on public facility pages. Your photo uses private storage. Photos are cropped to a square and stored without location metadata.</Text>
      <ResponsiveGrid>
        <Action secondary label={saved.has_avatar ? "Change profile photo" : "Add profile photo"} busy={busy === "photo"} disabled={!!busy || editing} onPress={() => void choosePhoto()} />
        {saved.has_avatar && !confirmRemove && <Action secondary label="Remove profile photo" disabled={!!busy || editing} onPress={() => setConfirmRemove(true)} />}
        {!editing && <Action label="Edit profile" disabled={!!busy} onPress={() => { setNotice(undefined); setEditing(true); }} />}
      </ResponsiveGrid>
      <Text style={s.help}>JPEG, PNG, or WebP · Up to 2 MB</Text>
      {confirmRemove && <View style={s.editor}>
        <Text style={styles.body}>Remove your photo and use your initials instead?</Text>
        <Action label="Confirm photo removal" busy={busy === "remove"} disabled={!!busy} onPress={() => void perform("remove", removeAvatar)} />
        <Action secondary label="Keep photo" disabled={!!busy} onPress={() => setConfirmRemove(false)} />
      </View>}
      {editing && <View style={s.editor}>
        <Text style={s.label}>Full name</Text>
        <TextInput accessibilityLabel="Full name" autoComplete="name" value={name} onChangeText={setName} maxLength={80} editable={!busy} style={[styles.control, s.input]} />
        <Text style={s.help}>{name.length}/80 characters</Text>
        <Text style={s.label}>Short bio</Text>
        <TextInput accessibilityLabel="Short bio" value={bio} onChangeText={setBio} maxLength={280} multiline numberOfLines={4} editable={!busy}
          placeholder="A little about you and what accessibility means to you" style={[styles.control, s.bio]} />
        <Text style={s.help}>{bio.length}/280 characters</Text>
        <ResponsiveGrid>
          <Action label="Save profile" busy={busy === "save"} disabled={!!busy || !nameValid}
            onPress={() => void perform("save", (signal) => saveAccountProfile(name, bio, saved.updated_at, signal))} />
          <Action secondary label="Cancel editing" disabled={!!busy} onPress={() => { setName(saved.full_name ?? ""); setBio(saved.bio); setEditing(false); setNotice(undefined); }} />
        </ResponsiveGrid>
      </View>}
      {notice && <Notice text={notice.text} error={notice.error} />}
      {notice?.error && <Action secondary label="Reload saved profile" disabled={!!busy} onPress={refresh} />}
      {imageFailed && <><Text style={s.help}>Your photo could not load. Refresh to renew its private link.</Text><Action secondary label="Refresh profile photo" onPress={refresh} /></>}
    </AppCard>
  </>;
}

export function ProfileScreen({ admin = false }: { admin?: boolean }) {
  const { profile, session } = useAuth();
  const account = useBackendRequest(getAccountProfile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function leave() {
    setError(""); setBusy(true);
    try { await signOut(); } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not sign out. Try again."); }
    finally { setBusy(false); }
  }
  return <AppScreen admin={admin} title={admin ? "Admin Profile" : "Profile"} description="A little about you. Your contributions, your community.">
    {account.result.kind === "loading" && <AppCard title="Your profile"><Text accessibilityLiveRegion="polite" style={styles.body}>Loading your profile…</Text></AppCard>}
    {account.result.kind === "error" && <AppCard title="Your profile"><Notice text={account.result.message} error /><Action label="Retry profile" secondary onPress={account.retry} /></AppCard>}
    {account.result.kind === "success" && <ProfileDetails key={`${account.result.data.id}:${account.result.data.updated_at}:${account.result.data.avatar_url}`} account={account.result.data} refresh={account.retry} />}
    <AppCard title="Account and workspace">
      <Text style={s.label}>Email address</Text>
      <Text style={styles.body}>{session?.user.email || "Email unavailable"}</Text>
      <Text style={s.help}>Manage your sign-in details in Account settings. Your account role is managed by an administrator.</Text>
      <WorkspaceLink href="/account-settings" label="Account settings" />
      <WorkspaceLink href="/(user)/reports" label="Go to My Reports" />
      {profile?.role === "admin" && <WorkspaceLink href={admin ? "/(user)/home" : "/(admin)/dashboard"} label={admin ? "Open community workspace" : "Open admin workspace"} />}
      <Action secondary label="Sign out" busy={busy} onPress={() => void leave()} />
      {!!error && <Notice error text={error} />}
    </AppCard>
  </AppScreen>;
}

const s = StyleSheet.create({
  identity: { flexDirection: "row", alignItems: "center", gap: 24 },
  stacked: { alignItems: "flex-start", flexDirection: "column", gap: 16 },
  identityText: { flex: 1, gap: 6, minWidth: 0 },
  avatar: { width: 104, height: 104, borderRadius: 52, backgroundColor: "#ECE8FF", borderWidth: 3, borderColor: "#DED7FF", overflow: "hidden", alignItems: "center", justifyContent: "center" },
  photo: { width: "100%", height: "100%" },
  initials: { color: palette.tealDark, fontSize: 34, fontWeight: "700" },
  name: { fontSize: 27, lineHeight: 35, letterSpacing: -0.7, fontWeight: "700", color: palette.ink },
  role: { color: palette.tealDark, fontSize: 14, fontWeight: "600" },
  stat: { padding: 20, borderRadius: 18, backgroundColor: "#F5F3FF", gap: 5 },
  statNumber: { fontSize: 30, fontWeight: "700", color: palette.tealDark },
  statLabel: { fontSize: 15, fontWeight: "600", color: palette.ink },
  help: { fontSize: 14, lineHeight: 21, color: palette.muted },
  label: { color: palette.ink, fontSize: 15, fontWeight: "600" },
  editor: { gap: 12, padding: 20, borderRadius: 18, borderWidth: 1, borderColor: palette.border, backgroundColor: "#FAFAFF" },
  input: { fontSize: 16, paddingVertical: 13, color: palette.ink },
  bio: { minHeight: 116, fontSize: 16, paddingVertical: 13, color: palette.ink, textAlignVertical: "top" },
  actions: { gap: 12, flexDirection: "row", flexWrap: "wrap" },
});
