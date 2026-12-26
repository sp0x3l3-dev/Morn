import com.zigythebird.playeranimcore.animation.Animation;
import com.zigythebird.playeranimcore.loading.PlayerAnimatorLoader;
import java.io.*;
public class Verify{
  public static void main(String[] a)throws Exception{
    for(int i=0;i<176;i++){
      try(var stream=Verify.class.getResourceAsStream("/assets/morn/dance/"+i+".json")){
        Animation anim=PlayerAnimatorLoader.GSON.fromJson(new InputStreamReader(stream),Animation.class);
        if(!anim.uuid().toString().equals("6711aa47-ddd3-48b8-8358-927f58bc%04x".formatted(i)))throw new AssertionError(anim.uuid());
      }
    }
    System.out.println("Verified all routines");
  }
}
