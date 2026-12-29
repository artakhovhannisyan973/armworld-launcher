package am.armworld.tabfaces;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class ArmWorldChatName {
    private static final Pattern RANKED = Pattern.compile(
        "\\](?:\\s|\\u00a7[0-9a-fk-or]){0,12}\\[(?:[^\\]\\r\\n]{1,32})\\]" +
        "(?:\\s|\\u00a7[0-9a-fk-or]){0,12}([A-Za-z0-9_]{1,16})(?=\\s|:|\\u00a7|$)",
        Pattern.CASE_INSENSITIVE);
    public static String choose(String clickedName, String line) {
        if (clickedName != null && clickedName.matches("[A-Za-z0-9_]{1,16}")) return clickedName;
        if (line == null) return null;
        Matcher matcher = RANKED.matcher(line);
        return matcher.find() ? matcher.group(1) : null;
    }
}
