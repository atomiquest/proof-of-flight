/*
 * KHR_materials_emissive_strength for THREE.GLTFLoader r128 (support arrived
 * in r138). Blender writes emission above 1.0 as emissiveFactor (<= 1) plus
 * this extension; without the plugin r128 drops the strength and glows look dim.
 *
 *   <script src=".../three.min.js"></script>
 *   <script src=".../GLTFLoader.js"></script>
 *   <script src="tools/blender/gltf-emissive-strength.js"></script>
 *   const loader = new THREE.GLTFLoader();
 *   loader.register((parser) => new THREE.GLTFEmissiveStrengthPlugin(parser));
 *
 * The strength becomes material.emissiveIntensity, so the game can pulse a
 * glow with mesh.material.emissiveIntensity = base * (1 + 0.3 * Math.sin(t)).
 */
(function () {
	'use strict';

	class GLTFEmissiveStrengthPlugin {

		constructor( parser ) {

			this.parser = parser;
			this.name = 'KHR_materials_emissive_strength';

		}

		extendMaterialParams( materialIndex, materialParams ) {

			const def = this.parser.json.materials[ materialIndex ];
			const ext = def.extensions && def.extensions[ this.name ];
			if ( ext && typeof ext.emissiveStrength === 'number' ) {

				materialParams.emissiveIntensity = ext.emissiveStrength;

			}

			return Promise.resolve();

		}

	}

	if ( typeof THREE !== 'undefined' ) THREE.GLTFEmissiveStrengthPlugin = GLTFEmissiveStrengthPlugin;

}() );
