import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Icon from "@/components/Icon";
import { coverSource, stillSource, type Access, type Title } from "@/services/HarborClient";
import { colors } from "@/services/theme";

// The upright cover of a show or movie. Without one, it is made from a wide picture, or
// from a scene with the title on it.
export default function Cover({ title: t, access, width }: { title: Title; access: Access | null; width: number }) {
  const size = { width, height: width * 1.5 };
  if (access && t.poster) {
    return <Image source={coverSource(access, t.key, "poster", t.poster)} contentFit="cover" transition={150} style={[styles.cover, size]} />;
  }
  const wide = access && t.backdrop ? coverSource(access, t.key, "backdrop", t.backdrop) : null;
  const still = access && !wide && t.still ? stillSource(access, t.still) : null;
  return (
    <View style={[styles.cover, size]}>
      {wide && (
        <>
          <Image source={wide} contentFit="cover" blurRadius={30} style={StyleSheet.absoluteFill} />
          <View style={styles.dim} />
          <Image source={wide} contentFit="contain" transition={150} style={StyleSheet.absoluteFill} />
        </>
      )}
      {still && <Image source={still} contentFit="cover" transition={150} style={StyleSheet.absoluteFill} />}
      {!wide && !still && <Icon name="movies" size={width / 4} color={colors.tertiary} />}
      <LinearGradient colors={["transparent", "rgba(0,0,0,0.85)"]} style={styles.shade} />
      <Text style={[styles.title, { fontSize: width / 8 }]} numberOfLines={3} adjustsFontSizeToFit>
        {t.title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { borderRadius: 12, overflow: "hidden", backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.35)" },
  shade: { position: "absolute", left: 0, right: 0, bottom: 0, height: "55%" },
  title: { position: "absolute", left: 10, right: 10, bottom: 14, color: colors.text, fontWeight: "800", textAlign: "center" },
});
