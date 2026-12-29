package app.morn.client;
public final class CapeMotionTest {
    public static void main(String[] args) {
        CapeMotion cape=new CapeMotion();
        var idle=cape.sample(1,0,0,0);
        var walk=cape.sample(1,1,35,8);
        for(int t=2;t<80;t++)walk=cape.sample(1,t,35,8);
        if(Math.abs(walk.z()[0]-idle.z()[0])>1e-6)throw new AssertionError("Anchor moved");
        double first=Math.atan2(walk.z()[1]-walk.z()[0],walk.y()[0]-walk.y()[1]);
        double last=Math.atan2(walk.z()[16]-walk.z()[15],walk.y()[15]-walk.y()[16]);
        if(Math.abs(first-last)<.07)throw new AssertionError("Cape too rigid");
        for(int i=1;i<17;i++)if(Math.abs(Math.hypot(walk.z()[i]-walk.z()[i-1],walk.y()[i]-walk.y()[i-1])-1)>.0001)
            throw new AssertionError("Cloth stretched");
        System.out.println("Cape motion: anchored, curved and unstretched.");
    }
}
