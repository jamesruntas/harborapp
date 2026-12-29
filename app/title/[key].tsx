import { useEffect, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassButton, PrimaryButton } from "@/components/Button";
import Icon from "@/components/Icon";
import Message from "@/components/Message";
import MoviePlayer, { type Playing } from "@/components/MoviePlayer";
import { coverSource, stillSource, type Access, type Title, type Video } from "@/services/HarborClient";
import { library } from "@/services/library";
import { colors } from "@/services/theme";
import { duration, episodeName, loadTitles, seasonName, summary, titles } from "@/services/titles";

type Row = { video: Video; name: string; heading?: string };

// A show with its seasons and extras, or a movie.
export default function TitleScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const title = titles.use((s) => s.titles.find((t) => t.key === key));
  const loaded = titles.use((s) => s.loaded);
  const access = library.use((l) => l.access);
  const [chosen, setChosen] = useState<number | "extras" | null>(null);
  const [playing, setPlaying] = useState<Playing | null>(null);

  useEffect(() => {
    if (!loaded) void loadTitles();
  }, [loaded]);

  const back = <GlassButton icon="back" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/movies"))} />;
  if (!title) {
    return (
      <View style={styles.container}>
        <View style={[styles.back, { top: insets.top + 8 }]}>{back}</View>
        {loaded && <Message icon="movies" title="Not in Your Library" detail="This title is no longer in the folder on your PC." />}
      </View>
    );
  }

  const seasons = title.seasons ?? [];
  const extras = title.extras ?? [];
  const tab = chosen ?? (title.kind === "movie" ? "extras" : (seasons[0]?.number ?? "extras"));
  const season = seasons.find((s) => s.number === tab);
  const rows: Row[] = season
    ? season.episodes.map((video) => ({ video, name: episodeName(video, season.number) }))
    : extras.map((video, i) => ({
        video,
        name: video.title,
        heading: video.group && video.group !== extras[i - 1]?.group ? video.group : undefined,
      }));

  function play(video: Video, name: string) {
    const code = season && season.number > 0 ? `S${season.number} E${video.number ?? 0}` : "";
    setPlaying({ id: video.id, title: video.title && code ? `${code} · ${video.title}` : code || name, show: title!.title });
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={rows}
        keyExtractor={(r) => String(r.video.id)}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <View>
            <Header title={title} access={access} width={width} />
            {title.movie && <PlayMovie video={title.movie} onPress={() => play(title.movie!, title.title)} />}
            {title.kind === "show" && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {seasons.map((s) => (
                  <Chip key={s.number} label={seasonName(s.number)} selected={tab === s.number} onPress={() => setChosen(s.number)} />
                ))}
                {extras.length > 0 && <Chip label="Extras" selected={tab === "extras"} onPress={() => setChosen("extras")} />}
              </ScrollView>
            )}
            {season && (
              <View style={styles.season}>
                {access && season.cover && (
                  <Image source={coverSource(access, title.key, season.number, season.cover)} contentFit="cover" transition={150} style={styles.seasonCover} />
                )}
                <View style={styles.flex}>
                  <Text style={styles.seasonName}>{seasonName(season.number)}</Text>
                  <Text style={styles.detail}>{`${season.episodes.length} ${season.number === 0 ? "video" : "episode"}${season.episodes.length === 1 ? "" : "s"}`}</Text>
                </View>
              </View>
            )}
            {!season && extras.length > 0 && (
              <View style={styles.season}>
                <Text style={styles.seasonName}>Extras</Text>
              </View>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <>
            {item.heading && <Text style={styles.group}>{item.heading}</Text>}
            <VideoRow row={item} access={access} onPress={() => play(item.video, item.name)} />
          </>
        )}
      />
      <View style={[styles.back, { top: insets.top + 8 }]}>{back}</View>
      {playing && <MoviePlayer playing={playing} onClose={() => setPlaying(null)} />}
    </View>
  );
}

function Header({ title, access, width }: { title: Title; access: Access | null; width: number }) {
  const source = !access
    ? null
    : title.backdrop
      ? coverSource(access, title.key, "backdrop", title.backdrop)
      : title.still
        ? stillSource(access, title.still)
        : title.poster
          ? coverSource(access, title.key, "poster", title.poster)
          : null;
  return (
    <View style={{ height: Math.min(width * 0.8, 420) }}>
      {source && <Image source={source} contentFit="cover" transition={150} style={StyleSheet.absoluteFill} />}
      <LinearGradient colors={["rgba(0,0,0,0.35)", "transparent", colors.background]} locations={[0, 0.35, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.titles}>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={2} adjustsFontSizeToFit>
          {title.title}
        </Text>
        <Text style={styles.detail}>{summary(title)}</Text>
      </View>
    </View>
  );
}

function PlayMovie({ video, onPress }: { video: Video; onPress: () => void }) {
  if (video.broken) return <Text style={[styles.detail, styles.movie]}>{INCOMPLETE}</Text>;
  return (
    <PrimaryButton onPress={onPress} style={styles.movie}>
      Play
    </PrimaryButton>
  );
}

const INCOMPLETE = "Incomplete file on your PC";

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={() => {
        void Haptics.selectionAsync();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, selected && styles.chosen]}
    >
      <Text style={[styles.chipLabel, selected && styles.chosenLabel]}>{label}</Text>
    </Pressable>
  );
}

function VideoRow({ row, access, onPress }: { row: Row; access: Access | null; onPress: () => void }) {
  const { video, name } = row;
  return (
    <Pressable
      onPress={onPress}
      disabled={video.broken}
      accessibilityRole="button"
      accessibilityLabel={video.broken ? `${name}, ${INCOMPLETE}` : name}
      style={({ pressed }) => [styles.row, pressed && styles.pressed, video.broken && styles.broken]}
    >
      <View style={styles.still}>
        {access && !video.broken && (
          <Image source={stillSource(access, video.id)} recyclingKey={String(video.id)} contentFit="cover" transition={150} style={StyleSheet.absoluteFill} />
        )}
        {video.broken ? (
          <Icon name="problem" size={20} color={colors.secondary} />
        ) : (
          <View style={styles.play}>
            <Icon name="play" size={12} />
          </View>
        )}
      </View>
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={2}>
          {name}
        </Text>
        <Text style={styles.detail}>{video.broken ? INCOMPLETE : duration(video.seconds)}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  back: { position: "absolute", left: 16 },
  titles: { position: "absolute", left: 16, right: 16, bottom: 10, gap: 4 },
  title: { color: colors.text, fontSize: 32, fontWeight: "800" },
  detail: { color: colors.secondary, fontSize: 14 },
  movie: { marginHorizontal: 16, marginTop: 8 },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  chip: { height: 36, borderRadius: 18, paddingHorizontal: 15, justifyContent: "center", backgroundColor: colors.surface },
  chosen: { backgroundColor: colors.text },
  chipLabel: { color: colors.text, fontSize: 15, fontWeight: "600" },
  chosenLabel: { color: colors.background },
  season: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  seasonCover: { width: 76, height: 110, borderRadius: 8, backgroundColor: colors.surface },
  seasonName: { color: colors.text, fontSize: 21, fontWeight: "700", marginBottom: 2 },
  group: { color: colors.secondary, fontSize: 15, fontWeight: "600", paddingHorizontal: 16, paddingTop: 16, paddingBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 7 },
  still: { width: 128, height: 72, borderRadius: 8, overflow: "hidden", backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  play: { width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
  name: { color: colors.text, fontSize: 16, fontWeight: "600", marginBottom: 3 },
  pressed: { opacity: 0.6 },
  broken: { opacity: 0.5 },
});
