package am.armworld.tabfaces;

import com.codeandcubes.mc1710.SkinsAndCapes;
import com.codeandcubes.core.resolve.GameIdentity;
import com.codeandcubes.core.resolve.SkinService;
import com.codeandcubes.core.platform.ResolvedSkin;

public final class ArmWorldSkinBridge {
    public static Object texture(String name) {
        if (name == null || !name.matches("[A-Za-z0-9_]{1,16}")) return null;
        try {
            SkinService service = SkinsAndCapes.SERVICE;
            if (service == null) return null;
            GameIdentity identity = GameIdentity.of(name);
            service.request(identity);
            ResolvedSkin skin = service.resolved(identity);
            return skin != null && skin.hasSkin() ? skin.skinTextureId() : null;
        } catch (LinkageError unavailable) {
            return null;
        }
    }
}
