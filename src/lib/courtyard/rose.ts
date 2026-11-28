/** A red rose, made on the phone: a thin stem with two leaves and a bloom of overlapping petals, drawn half as big
 *  again as a real one (about 50 cm) so it reads on a phone. Its stem starts at the group's origin and the bloom is up
 *  (+y); the petals glow very slightly, so it still reads by lamplight at night. */
import * as T from 'three';

export function buildRose() {
  const group = new T.Group();
  group.name = 'rose';
  const green = new T.MeshStandardMaterial({ color: '#2f6b2a', roughness: .7 });
  const red = new T.MeshStandardMaterial({ color: '#d4142f', roughness: .45, emissive: '#5a0010', emissiveIntensity: .5 });
  const deep = new T.MeshStandardMaterial({ color: '#a00c22', roughness: .5, emissive: '#3a000a', emissiveIntensity: .5 });
  const geometries: T.BufferGeometry[] = [];
  const part = (geometry: T.BufferGeometry, material: T.Material) => { geometries.push(geometry); const m = new T.Mesh(geometry, material); group.add(m); return m; };
  part(new T.CylinderGeometry(.0035, .0045, .3, 6), green).position.y = .15;
  for (const [y, side] of [[.12, 1], [.19, -1]] as const) {
    const leaf = part(new T.SphereGeometry(.02, 8, 6), green);
    leaf.scale.set(1, .22, .5); leaf.position.set(side * .018, y, 0); leaf.rotation.z = side * .55;
  }
  const sepal = part(new T.ConeGeometry(.016, .02, 6), green); sepal.position.y = .3; sepal.rotation.x = Math.PI;
  // the bloom: an inner bud and two rings of petals opening outwards
  const bud = part(new T.SphereGeometry(.017, 10, 8), deep); bud.scale.set(1, 1.25, 1); bud.position.y = .325;
  for (const [count, radius, lean, size, y] of [[5, .012, .35, .02, .322], [7, .02, .7, .024, .316]] as const) {
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + (count === 7 ? .4 : 0);
      const petal = part(new T.SphereGeometry(size, 10, 8), red);
      petal.scale.set(1, 1.05, .32);
      petal.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);
      petal.rotation.set(0, -a + Math.PI / 2, 0);
      petal.rotateX(-lean);
    }
  }
  group.scale.setScalar(1.5);
  group.visible = false;
  return { group, dispose() { geometries.forEach(g => g.dispose()); green.dispose(); red.dispose(); deep.dispose(); group.removeFromParent(); } };
}
