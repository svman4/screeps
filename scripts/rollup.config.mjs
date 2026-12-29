import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import typescript from '@rollup/plugin-typescript';
import terser from '@rollup/plugin-terser';
import copy from 'rollup-plugin-copy';

// Ελέγχουμε αν το build τρέχει σε production mode
const isProd = process.env.BUILD === 'prod';

// Ο φάκελος του τοπικού Screeps server (όπως ήταν στο package.json σου)
//const screepsServerDir = 'C:/Users/gerak/AppData/Local/Screeps/scripts/screeps.com/testing';
const screepsServerDir = 'C:/Users/gerak/AppData/Local/Screeps/scripts/jayseegames_com___21025/testing';
//const screepsServerDir = 'C:/Users/gerak/AppData/Local/Screeps/scripts/jayseegames_com___21025/testing';

export default {
  input: 'src/main.ts',
  output: {
    file: 'dist/main.js',
    format: 'cjs', // CommonJS format που απαιτεί η μηχανή του Screeps
    sourcemap: !isProd, // Sourcemaps μόνο στο debug για εύκολο εντοπισμό σφαλμάτων

  },
  // Αγνοούμε το lodash γιατί το παρέχει έτοιμο το περιβάλλον του Screeps
  external: ['lodash'],
  plugins: [
    resolve({ rootDir: 'src' }),
    commonjs(),
    typescript({
      tsconfig: './tsconfig.json',
      sourceMap: !isProd,
      inlineSources: !isProd,
      outDir: 'dist',
    }),
    // Στο PRODUCTION: Αφαιρούμε σχόλια, αχρησιμοποίητο κώδικα και συμπιέζουμε ονόματα
    isProd && terser({
      compress: {
        dead_code: true,
        drop_debugger: true,
        unused: true,
        passes: 4 // Διπλό πέρασμα για μέγιστη αφαίρεση περιττού κώδικα
      },
      mangle: {
        // Προστατεύουμε το 'loop' ώστε να μην το μετονομάσει και χαθεί το entry point του Screeps
        reserved: ['loop']
      },
      format: {
        comments: false // Αφαιρεί όλα τα σχόλια
      }
    }),
    // Στο DEBUG: Αντιγράφουμε το dist/main.js (και το .map αν υπάρχει) στον server
    !isProd && copy({
      targets: [
        { src: 'dist/main.js*', dest: screepsServerDir }
      ],
      hook: 'writeBundle', // Εκτελείται ΑΦΟΥ γραφτεί το νέο main.js
      verbose: true
    })
  ].filter(Boolean) // Αφαιρεί τα false values από τον πίνακα των plugins
};