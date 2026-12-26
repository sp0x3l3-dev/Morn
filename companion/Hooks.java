package app.morn.hooks;

import app.morn.client.Attachments;
import app.morn.client.Skins;
import com.mojang.blaze3d.platform.NativeImage;
import io.github.kosmx.emotes.main.EmoteHolder;
import java.util.concurrent.CompletableFuture;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.player.AbstractClientPlayer;
import net.minecraft.client.renderer.texture.SkinTextureDownloader;
import net.minecraft.core.ClientAsset;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

// Only the local distance predicate is changed. Server and safety checks remain active.
@Mixin(value=EmoteHolder.class, remap=false)
abstract class MotionMixin {
    @Inject(method="canRunEmote",at=@At("HEAD"),cancellable=true)
    private static void morn$move(AbstractClientPlayer player, CallbackInfoReturnable<Boolean> result) {
        if (player==Minecraft.getInstance().player && player!=null && player.isAlive()) result.setReturnValue(true);
    }
}

@Mixin(value=PlayerInfo.class, remap=false)
abstract class SkinMixin {
    @Inject(method="getSkin",at=@At("RETURN"),cancellable=true)
    private void morn$refresh(CallbackInfoReturnable<PlayerSkin> result) {
        var profile=((PlayerInfo)(Object)this).getProfile().id();
        var updated=Skins.override(profile);
        var base=updated!=null?updated:result.getReturnValue();
        if(base!=null && base.cape()!=null && Attachments.localCape(profile))
            result.setReturnValue(new PlayerSkin(base.body(),null,base.elytra(),base.model(),base.secure()));
        else if(updated!=null) result.setReturnValue(updated);
    }
}

@Mixin(value=SkinTextureDownloader.class, remap=false)
abstract class TextureMixin {
    @Inject(method="registerTextureInManager",at=@At("HEAD"))
    private void morn$texture(ClientAsset.Texture texture, NativeImage image,
                              CallbackInfoReturnable<CompletableFuture<ClientAsset.Texture>> result) {
        Attachments.capture(texture.texturePath(),image);
    }
}
