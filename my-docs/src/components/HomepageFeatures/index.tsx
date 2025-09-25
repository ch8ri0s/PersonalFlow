import type { ReactNode } from 'react';
import clsx from 'clsx';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

type FeatureItem = {
  title: string;
  Svg: React.ComponentType<React.ComponentProps<'svg'>>;
  description: ReactNode;
};

const FeatureList: FeatureItem[] = [
  {
    title: 'Privacy-First',
    Svg: require('@site/static/img/logo.svg').default,
    description: (
      <>
        PersonalFlow keeps all your contact data on your device with optional,
        selective cloud integrations. Full data sovereignty for professionals.
      </>
    ),
  },
  {
    title: 'AI-Enhanced',
    Svg: require('@site/static/img/logo.svg').default,
    description: (
      <>
        Intelligent contact deduplication, automated company extraction, and
        relationship insights powered by local-first AI processing.
      </>
    ),
  },
  {
    title: 'Developer-Friendly',
    Svg: require('@site/static/img/logo.svg').default,
    description: (
      <>
        Built with Electron, React, and TypeScript. Comprehensive documentation,
        BDD specifications, and clear implementation guides.
      </>
    ),
  },
];

function Feature({ title, Svg, description }: FeatureItem) {
  return (
    <div className={clsx('col col--4')}>
      <div className="text--center">
        <Svg className={styles.featureSvg} role="img" />
      </div>
      <div className="text--center padding-horiz--md">
        <Heading as="h3">{title}</Heading>
        <p>{description}</p>
      </div>
    </div>
  );
}

export default function HomepageFeatures(): ReactNode {
  return (
    <section className={styles.features}>
      <div className="container">
        <div className="row">
          {FeatureList.map((props, idx) => (
            <Feature key={idx} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}
