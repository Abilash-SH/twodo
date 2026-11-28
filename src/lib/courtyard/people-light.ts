/** Light on the people in Explore after dark: a warm key from the camera's side, a cool rim from behind (the night
 *  sky on their edges) and the warm light of the lamps nearest to you. It is added to the people's own materials
 *  (a few lines in three.js's standard shader), so faces and clothes read at night while the city keeps its own,
 *  darker light. It is real diffuse light on the skin's colour and shape, never a flat glow. */
import * as T from 'three';

export const LAMPS = 3;
/** shared by every person's material: the scene sets them each frame (all off by day) */
export const peopleLight = {
  personKeyDir: { value: new T.Vector3(0, 1, 0) }, personKeyColor: { value: new T.Color(0, 0, 0) },
  personRimDir: { value: new T.Vector3(0, 1, 0) }, personRimColor: { value: new T.Color(0, 0, 0) },
  personLampPos: { value: Array.from({ length: LAMPS }, () => new T.Vector3(0, -100, 0)) },
  personLampColor: { value: Array.from({ length: LAMPS }, () => new T.Color(0, 0, 0)) },
};

const DECLARE = `
uniform vec3 personKeyDir; uniform vec3 personKeyColor; uniform vec3 personRimDir; uniform vec3 personRimColor;
uniform vec3 personLampPos[${LAMPS}]; uniform vec3 personLampColor[${LAMPS}];`;
const ADD = `
{
  vec3 keyDir = normalize((viewMatrix * vec4(personKeyDir, 0.0)).xyz), rimDir = normalize((viewMatrix * vec4(personRimDir, 0.0)).xyz);
  // a soft key that wraps a little round the face, and a rim on the edges turned towards the light behind
  vec3 extra = personKeyColor * max((dot(geometryNormal, keyDir) + .35) / 1.35, 0.0);
  extra += personRimColor * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 2.5) * saturate(dot(geometryNormal, rimDir) + .45);
  for (int i = 0; i < ${LAMPS}; i++) {
    vec3 toLamp = (viewMatrix * vec4(personLampPos[i], 1.0)).xyz - geometryPosition;
    float far = length(toLamp);
    extra += personLampColor[i] * saturate(dot(geometryNormal, toLamp / max(far, .001))) / (1.0 + far * far * .3);
  }
  reflectedLight.directDiffuse += extra * BRDF_Lambert(material.diffuseContribution);
}`;

/** give a person's material the night light (a material of this scene's own, never a shared one) */
export function lightPerson(material: T.Material) {
  if (!(material instanceof T.MeshStandardMaterial)) return;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, peopleLight);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>' + DECLARE)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>' + ADD);
  };
  material.customProgramCacheKey = () => 'twodo-person-light';
  material.needsUpdate = true;
}
